import type { Context } from "hono";
import { authenticateRead } from "./auth";
import {
	clampLimit,
	decodeOffsetCursor,
	encodeOffsetCursor,
	parseRepoStateJson,
	toInt,
	toNullableInt,
} from "./db";
import { isPinnedRepoKey, loadPinnedSet } from "./pins";
import type { Env, PullSafetyReport, PullSafetyVerdict, RepoState } from "./types";

interface LatestRepoRow {
	machine_id: string;
	repo_key: string;
	name: string;
	path: string;
	dirty_count: unknown;
	ahead_count: unknown;
	behind_count: unknown;
	default_behind_origin: unknown;
	stash_count: unknown;
	state_json: string;
}

export interface PullSafetyQueryItem extends PullSafetyReport {
	machine_id: string;
	repo_key: string;
	name: string;
	path: string;
	analysis_depth: "full" | "summary_fallback";
	pinned: boolean;
}

function buildFallbackReport(row: LatestRepoRow, state: RepoState | null): PullSafetyReport {
	const defaultBranch = state?.default_branch ?? "main";
	const ahead = state?.default_ahead_origin ?? toInt(row.ahead_count);
	const behind = toNullableInt(row.default_behind_origin) ?? toInt(row.behind_count);
	const dirty = toInt(row.dirty_count);
	const stashCount = toInt(row.stash_count);
	const hasTarget = Boolean(state?.remote_url && state.default_behind_origin !== null);
	const onDefault = Boolean(state && !state.detached && state.current_branch === defaultBranch);

	let verdict: PullSafetyVerdict = "unknown";
	let safeToFf = false;
	let reason =
		"Pre-1.10.0 snapshot lacks file-level pull safety details; re-scan locally or via CLI review-pull.";

	if (!hasTarget) {
		verdict = "no_remote_target";
		reason = `No remote tracking ref available for origin/${defaultBranch}.`;
	} else if (!onDefault) {
		verdict = "not_on_default_branch";
		const branchName = state?.detached ? "detached HEAD" : (state?.current_branch ?? "unknown");
		reason = `Checked out on '${branchName}' rather than '${defaultBranch}'.`;
	} else if (behind === 0 && ahead === 0) {
		verdict = "up_to_date";
		reason = `${defaultBranch} is up to date with origin/${defaultBranch}.`;
	} else if (ahead > 0) {
		verdict = "diverged_unpushed";
		reason = `${defaultBranch} has ${ahead} unpushed local commit(s) ahead of origin/${defaultBranch}.`;
	} else if (dirty === 0) {
		verdict = "safe_fast_forward";
		safeToFf = true;
		reason = `${defaultBranch} is ${behind} commit(s) behind origin/${defaultBranch} with a clean working tree (summary check; re-scan with v1.10.0+ for full incoming file list).`;
	} else {
		verdict = "needs_stash_non_overlapping";
		safeToFf = false;
		reason = `${defaultBranch} is ${behind} commit(s) behind with ${dirty} uncommitted/untracked item(s); pre-1.10.0 snapshot cannot check file collisions safely.`;
	}

	return {
		target_ref: hasTarget ? `origin/${defaultBranch}` : null,
		verdict,
		safe_to_ff: safeToFf,
		reason,
		behind_count: behind,
		ahead_count: ahead,
		local_staged_files: [],
		local_modified_files: [],
		local_untracked_files: [],
		local_files_truncated: dirty > 0,
		incoming_files: [],
		incoming_files_truncated: false,
		incoming_commits: [],
		overlapping_local_files: [],
		merge_tree_conflicts: [],
		stash_count: stashCount,
	};
}

export async function queryPullSafety(
	env: Env,
	opts: {
		machine?: string;
		repo_key?: string;
		only_behind?: boolean;
		verdict?: string;
		pinned_only?: boolean;
		limit: number;
		cursor?: string;
	},
) {
	const limit = clampLimit(opts.limit, 25, 100);
	const offset = decodeOffsetCursor(opts.cursor);
	const onlyBehind = opts.only_behind ?? true;
	const pinnedSet = await loadPinnedSet(env.DB);

	const where: string[] = [];
	const binds: unknown[] = [];
	if (opts.machine) {
		binds.push(opts.machine);
		where.push(`machine_id = ?${binds.length}`);
	}
	if (opts.repo_key) {
		binds.push(opts.repo_key);
		where.push(`repo_key = ?${binds.length}`);
	}
	const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

	const rows = await env.DB.prepare(
		`SELECT machine_id, repo_key, name, path, dirty_count, ahead_count, behind_count, default_behind_origin, stash_count, state_json
     FROM latest_repo_state ${whereSql}
     ORDER BY COALESCE(default_behind_origin, behind_count) DESC, machine_id ASC, repo_key ASC`,
	)
		.bind(...binds)
		.all<LatestRepoRow>();

	const matched: PullSafetyQueryItem[] = [];
	const summary = {
		total: 0,
		safe_fast_forward: 0,
		needs_review_or_stash: 0,
		blocked: 0,
		diverged_or_other_branch: 0,
	};

	for (const row of rows.results) {
		const pinned = isPinnedRepoKey(pinnedSet, row.repo_key);
		if (opts.pinned_only === true && !pinned) continue;
		const state = parseRepoStateJson(row.state_json);
		const fullReport = state?.pull_safety ?? null;
		const report = fullReport ?? buildFallbackReport(row, state);

		if (onlyBehind && report.behind_count === 0) continue;
		if (opts.verdict && report.verdict !== opts.verdict) continue;

		summary.total += 1;
		switch (report.verdict) {
			case "safe_fast_forward":
				summary.safe_fast_forward += 1;
				break;
			case "needs_stash_non_overlapping":
				summary.needs_review_or_stash += 1;
				break;
			case "blocked_collision":
			case "blocked_conflict":
				summary.blocked += 1;
				break;
			case "diverged_unpushed":
			case "not_on_default_branch":
				summary.diverged_or_other_branch += 1;
				break;
		}

		matched.push({
			machine_id: row.machine_id,
			repo_key: row.repo_key,
			name: row.name,
			path: row.path,
			analysis_depth: fullReport ? "full" : "summary_fallback",
			pinned,
			...report,
		});
	}

	const ordered = [
		...matched.filter((item) => item.pinned),
		...matched.filter((item) => !item.pinned),
	];
	const pageItems = ordered.slice(offset, offset + limit);
	const hasMore = offset + limit < ordered.length;

	return {
		items: pageItems,
		summary,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
	};
}

export async function handleGetPullSafety(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}

	const machine = c.req.query("machine")?.trim() || undefined;
	const repoKey = c.req.query("repo_key")?.trim() || undefined;
	const verdict = c.req.query("verdict")?.trim() || undefined;
	const onlyBehindRaw = c.req.query("only_behind");
	const onlyBehind = onlyBehindRaw !== "false" && onlyBehindRaw !== "0";
	const pinnedOnly = c.req.query("pinned_only") === "true" || c.req.query("pinned_only") === "1";
	const limit = clampLimit(c.req.query("limit"), 25, 100);
	const cursor = c.req.query("cursor")?.trim() || undefined;

	try {
		const res = await queryPullSafety(c.env, {
			machine,
			repo_key: repoKey,
			only_behind: onlyBehind,
			verdict,
			pinned_only: pinnedOnly,
			limit,
			cursor,
		});
		return c.json(res);
	} catch (err) {
		console.error("get_pull_safety_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}
