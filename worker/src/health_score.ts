import type { Context } from "hono";
import { authenticateRead } from "./auth";
import { parseRepoStateJson } from "./db";
import { getTargetConventionVersion } from "./prep_state";
import { loadRepoAliasMap, resolveCanonicalRepoKey } from "./repo_identity";
import type { Env, RepoState } from "./types";

const DAY_SECS = 86400;
const DATED_PLAN_RE = /(?:^|\/)\d{4}-\d{2}-\d{2}-/;

export interface HealthFixItem {
	dimension: string;
	points_lost: number;
	fix: string;
}

export interface RepoConventionHealth {
	repo_key: string;
	repo_name: string;
	score: number;
	max_score: 100;
	config_points: number;
	instruction_block_points: number;
	recent_plans_points: number;
	hygiene_points: number;
	identity_points: number;
	fixes: HealthFixItem[];
}

export function computeRepoConventionHealth(
	repo: RepoState,
	canonicalRepoKey: string,
	nowSecs: number,
	targetVersion: number,
): RepoConventionHealth {
	const fixes: HealthFixItem[] = [];
	const prep = repo.prep_summary ?? null;

	// 1. Config present and on current convention version (25 pts)
	let configPoints = 0;
	if (prep?.local_only) {
		configPoints = 25;
	} else if (prep?.config_present && (prep.convention_version ?? 0) >= targetVersion) {
		configPoints = 25;
	} else if (prep?.config_present) {
		configPoints = 12;
		fixes.push({
			dimension: "config",
			points_lost: 13,
			fix: `Upgrade .repotracker/config.yml to convention_version: ${targetVersion}.`,
		});
	} else {
		fixes.push({
			dimension: "config",
			points_lost: 25,
			fix: `Run Prep to add .repotracker/config.yml (convention_version: ${targetVersion}) or mark local-only.`,
		});
	}

	// 2. Instruction block present in every existing agent file (20 pts)
	let blockPoints = 20;
	if (!prep?.local_only) {
		const instCount = prep?.instruction_file_count ?? 0;
		const blockCount = prep?.marked_block_count ?? 0;
		if (instCount > 0 && blockCount < instCount) {
			blockPoints = Math.round((blockCount / instCount) * 20);
			fixes.push({
				dimension: "instruction_blocks",
				points_lost: 20 - blockPoints,
				fix: `Add the marked RepoTracker block to all ${instCount} instruction file(s) (${blockCount}/${instCount} present).`,
			});
		} else if (instCount === 0 && !prep?.config_present) {
			blockPoints = 0;
			fixes.push({
				dimension: "instruction_blocks",
				points_lost: 20,
				fix: "Add AGENTS.md with the RepoTracker conventions block.",
			});
		}
	}

	// 3. Recent plans (last 90d) with status:, dated name, and phases/checkboxes (25 pts)
	const cutoff90d = nowSecs - 90 * DAY_SECS;
	const recentPlans = (repo.plans ?? []).filter((p) => !p.is_handoff && p.modified_at >= cutoff90d);
	let recentPoints = 25;
	if (recentPlans.length > 0) {
		let totalScore = 0;
		for (const p of recentPlans) {
			let s = 0;
			if (p.frontmatter_status) s += 1;
			if (DATED_PLAN_RE.test(p.path.replace(/\\/g, "/"))) s += 1;
			if (p.open_tasks + p.done_tasks + (p.partial_tasks ?? 0) > 0 || (p.phases?.length ?? 0) > 0) {
				s += 1;
			}
			totalScore += s / 3;
		}
		recentPoints = Math.round((totalScore / recentPlans.length) * 25);
		if (recentPoints < 25) {
			fixes.push({
				dimension: "recent_plans",
				points_lost: 25 - recentPoints,
				fix: "Add status: frontmatter, dated filenames (YYYY-MM-DD-slug.md), and phases/checkboxes to recent plans.",
			});
		}
	}

	// 4. No uncommitted plans older than 14 days and no scan truncation (15 pts)
	const cutoff14d = nowSecs - 14 * DAY_SECS;
	const oldUncommitted = (repo.plans ?? []).filter(
		(p) => !p.is_handoff && !p.committed && p.modified_at > 0 && p.modified_at < cutoff14d,
	);
	let hygienePoints = 15;
	if (oldUncommitted.length > 0) {
		hygienePoints -= 8;
		fixes.push({
			dimension: "uncommitted_plans",
			points_lost: 8,
			fix: `Commit or clean up ${oldUncommitted.length} uncommitted plan file(s) older than 14 days.`,
		});
	}
	if (repo.plans_truncated) {
		hygienePoints -= 7;
		fixes.push({
			dimension: "truncation",
			points_lost: 7,
			fix: "Add plan_ignores in .repotracker/config.yml or raise plan_max_per_repo so plans stop truncating.",
		});
	}

	// 5. Repo identity resolved across machines (15 pts)
	let identityPoints = 15;
	const isLocalKeyWithRemote = canonicalRepoKey.startsWith("local:") && Boolean(repo.remote_url);
	if (isLocalKeyWithRemote) {
		identityPoints = 0;
		fixes.push({
			dimension: "identity",
			points_lost: 15,
			fix: "Normalize the git origin remote URL or add a repo_aliases mapping so this repo dedups across machines.",
		});
	}

	const score = configPoints + blockPoints + recentPoints + hygienePoints + identityPoints;
	return {
		repo_key: canonicalRepoKey,
		repo_name: repo.name,
		score,
		max_score: 100,
		config_points: configPoints,
		instruction_block_points: blockPoints,
		recent_plans_points: recentPoints,
		hygiene_points: hygienePoints,
		identity_points: identityPoints,
		fixes,
	};
}

export async function queryConventionHealth(
	env: Env,
	repoKeyFilter?: string,
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const targetVersion = getTargetConventionVersion(env);
	const aliasMap = await loadRepoAliasMap(env);
	const targetCanonical = repoKeyFilter
		? resolveCanonicalRepoKey(repoKeyFilter, aliasMap)
		: undefined;

	const rows = await env.DB.prepare(
		"SELECT repo_key, scanned_at, state_json FROM latest_repo_state ORDER BY scanned_at DESC",
	).all<{ repo_key: string; scanned_at: unknown; state_json: string }>();

	const bestByRepo = new Map<string, RepoConventionHealth>();
	for (const row of rows.results) {
		const canonical = resolveCanonicalRepoKey(row.repo_key, aliasMap);
		if (targetCanonical && canonical !== targetCanonical) continue;
		if (bestByRepo.has(canonical)) continue;
		const state = parseRepoStateJson(row.state_json);
		if (!state) continue;
		bestByRepo.set(
			canonical,
			computeRepoConventionHealth(state, canonical, nowSecs, targetVersion),
		);
	}

	const repos = Array.from(bestByRepo.values()).sort(
		(a, b) => a.score - b.score || a.repo_name.localeCompare(b.repo_name),
	);
	const avgScore =
		repos.length > 0 ? Math.round(repos.reduce((sum, r) => sum + r.score, 0) / repos.length) : 0;

	return {
		target_convention_version: targetVersion,
		average_score: avgScore,
		repo_count: repos.length,
		repos,
	};
}

export async function handleGetConventionHealth(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		const repoKey = c.req.query("repo_key")?.trim() || undefined;
		return c.json(await queryConventionHealth(c.env, repoKey));
	} catch (err) {
		console.error("convention_health_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}
