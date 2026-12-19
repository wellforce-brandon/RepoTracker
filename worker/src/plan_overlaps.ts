import { clampLimit, toInt } from "./db";
import { loadCanonicalPlansIndex, loadPlanTagMaps, resolveEffectivePlanTags } from "./plan_tags";
import { loadRepoAliasMap, resolveCanonicalRepoKey } from "./repo_identity";
import type { Env, PlanEntry } from "./types";

export {
	getOverlapCluster,
	handleListOverlaps,
	handleResolveOverlap,
	listOverlaps,
	recordOverlap,
	resolveOverlap,
} from "./plan_overlaps_clusters";

const STOPWORDS = new Set([
	"the",
	"and",
	"for",
	"with",
	"from",
	"into",
	"that",
	"this",
	"plan",
	"spec",
	"phase",
	"step",
	"task",
	"tasks",
	"docs",
	"plans",
	"md",
	"add",
	"update",
	"use",
	"new",
	"all",
	"are",
	"was",
	"will",
	"not",
	"can",
	"via",
	"per",
]);

const DEFAULT_OVERLAP_THRESHOLD = 0.82;
const RESURFACE_SIMILARITY_DELTA = 0.1;

export function makeOverlapPairKey(keyA: string, keyB: string): [string, string, string] {
	const a = keyA.trim().toLowerCase();
	const b = keyB.trim().toLowerCase();
	return a <= b ? [`${a}||${b}`, a, b] : [`${b}||${a}`, b, a];
}

function repoOwner(canonicalRepoKey: string): string {
	const lower = canonicalRepoKey.toLowerCase();
	if (lower.startsWith("github.com/")) {
		return lower.slice("github.com/".length).split("/")[0] ?? "";
	}
	return lower.split(":")[0] ?? "";
}

function tokenize(text: string): Set<string> {
	const clean = text
		.toLowerCase()
		.replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
		.replace(/[^a-z0-9]+/g, " ");
	const out = new Set<string>();
	for (const tok of clean.split(/\s+/)) {
		if (tok.length >= 3 && !STOPWORDS.has(tok)) out.add(tok);
	}
	return out;
}

function diceSimilarity(a: Set<string>, b: Set<string>): number {
	if (a.size === 0 || b.size === 0) return 0;
	let inter = 0;
	for (const tok of a) {
		if (b.has(tok)) inter += 1;
	}
	return (2 * inter) / (a.size + b.size);
}

function planTokenSet(plan: PlanEntry): Set<string> {
	const file = plan.path.replace(/\\/g, "/").split("/").pop() ?? plan.path;
	const stem = file.replace(/\.md$/i, "");
	const phaseText = (plan.phases ?? []).map((p) => p.title).join(" ");
	const excerptHead = (plan.excerpt ?? "").slice(0, 600);
	return tokenize(`${plan.title ?? ""} ${stem} ${phaseText} ${excerptHead}`);
}

function computePlanSimilarity(
	a: PlanEntry,
	b: PlanEntry,
): {
	similarity: number;
	matched_phases: Array<{ phase_a: string; phase_b: string; similarity: number }>;
} {
	const titleA = tokenize(`${a.title ?? ""} ${a.path.split("/").pop() ?? ""}`);
	const titleB = tokenize(`${b.title ?? ""} ${b.path.split("/").pop() ?? ""}`);
	const titleSim = diceSimilarity(titleA, titleB);
	const bodySim = diceSimilarity(planTokenSet(a), planTokenSet(b));

	const matchedPhases: Array<{ phase_a: string; phase_b: string; similarity: number }> = [];
	let maxPhaseSim = 0;
	for (const pa of a.phases ?? []) {
		const ta = tokenize(`${pa.label} ${pa.title}`);
		for (const pb of b.phases ?? []) {
			const tb = tokenize(`${pb.label} ${pb.title}`);
			const s = diceSimilarity(ta, tb);
			if (s > maxPhaseSim) maxPhaseSim = s;
			if (s >= 0.72) {
				matchedPhases.push({
					phase_a: pa.title || pa.label,
					phase_b: pb.title || pb.label,
					similarity: Number(s.toFixed(3)),
				});
			}
		}
	}
	matchedPhases.sort((x, y) => y.similarity - x.similarity);

	const combined = Math.max(
		titleSim * 0.6 + bodySim * 0.4,
		titleSim * 0.85 + bodySim * 0.15,
		maxPhaseSim * 0.9,
	);
	return {
		similarity: Number(Math.min(1, combined).toFixed(3)),
		matched_phases: matchedPhases.slice(0, 5),
	};
}

interface DismissalRow {
	pair_key: string;
	kind: string;
	snooze_until: number | null;
	hash_a: string | null;
	hash_b: string | null;
	similarity_at_dismiss: number;
}

export async function loadDismissalsMap(db: D1Database): Promise<Map<string, DismissalRow>> {
	const map = new Map<string, DismissalRow>();
	try {
		const rows = await db
			.prepare("SELECT * FROM overlap_dismissals")
			.all<Record<string, unknown>>();
		for (const r of rows.results) {
			const pk = String(r.pair_key ?? "");
			if (!pk) continue;
			map.set(pk, {
				pair_key: pk,
				kind: String(r.kind ?? "not_duplicate"),
				snooze_until: r.snooze_until != null ? toInt(r.snooze_until) : null,
				hash_a: r.hash_a ? String(r.hash_a) : null,
				hash_b: r.hash_b ? String(r.hash_b) : null,
				similarity_at_dismiss:
					typeof r.similarity_at_dismiss === "number" ? r.similarity_at_dismiss : 0,
			});
		}
	} catch {
		// Gracefully degrade before migration 0012
	}
	return map;
}

export function isDismissalActive(
	d: DismissalRow | undefined,
	hashA: string | null,
	hashB: string | null,
	currentSim: number,
	nowSecs: number,
): boolean {
	if (!d) return false;
	if (d.kind === "snoozed" && d.snooze_until !== null && nowSecs >= d.snooze_until) {
		return false;
	}
	const hashChanged =
		(hashA !== null && d.hash_a !== null && hashA !== d.hash_a) ||
		(hashB !== null && d.hash_b !== null && hashB !== d.hash_b);
	if (hashChanged && currentSim - d.similarity_at_dismiss >= RESURFACE_SIMILARITY_DELTA) {
		return false;
	}
	return true;
}

export async function listOverlapCandidates(
	env: Env,
	filters: { repo_key?: string; min_similarity?: number; limit?: number } = {},
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const threshold = Math.max(0.3, Math.min(1, filters.min_similarity ?? DEFAULT_OVERLAP_THRESHOLD));
	const limit = clampLimit(filters.limit, 25, 100);
	const [aliasMap, tagMaps, allPlans, dismissals, recordedRows] = await Promise.all([
		loadRepoAliasMap(env),
		loadPlanTagMaps(env.DB),
		loadCanonicalPlansIndex(env),
		loadDismissalsMap(env.DB),
		env.DB.prepare("SELECT pair_key FROM plan_overlaps")
			.all<{ pair_key: string }>()
			.catch(() => ({ results: [] as Array<{ pair_key: string }> })),
	]);
	const recordedSet = new Set(recordedRows.results.map((r) => r.pair_key));
	const targetRepo = filters.repo_key
		? resolveCanonicalRepoKey(filters.repo_key, aliasMap)
		: undefined;

	const eligible = allPlans
		.filter(
			(p) =>
				!p.plan.is_handoff &&
				!p.repo.prep_summary?.counts_only &&
				!p.repo.prep_summary?.local_only &&
				Boolean(p.plan.title || p.plan.excerpt),
		)
		.map((entry) => ({
			...entry,
			owner: repoOwner(entry.canonical_repo_key),
			tags: resolveEffectivePlanTags(entry.plan, entry.plan_key, tagMaps).tags,
		}));

	const candidates: Array<{
		pair_key: string;
		plan_a: {
			plan_key: string;
			repo_key: string;
			path: string;
			title: string | null;
			content_hash: string | null;
		};
		plan_b: {
			plan_key: string;
			repo_key: string;
			path: string;
			title: string | null;
			content_hash: string | null;
		};
		similarity: number;
		scope: "same_repo" | "same_owner";
		matched_phases: Array<{ phase_a: string; phase_b: string; similarity: number }>;
	}> = [];

	for (let i = 0; i < eligible.length; i += 1) {
		const a = eligible[i];
		if (!a) continue;
		for (let j = i + 1; j < eligible.length; j += 1) {
			const b = eligible[j];
			if (!b) continue;
			if (
				targetRepo &&
				a.canonical_repo_key !== targetRepo &&
				b.canonical_repo_key !== targetRepo
			) {
				continue;
			}
			const sameRepo = a.canonical_repo_key === b.canonical_repo_key;
			const sameOwner = a.owner.length > 0 && a.owner === b.owner;
			if (!sameRepo) {
				if (!sameOwner) continue;
				const sharesTag = a.tags.some((t) => b.tags.includes(t));
				if (!sharesTag) continue;
			}

			const [pairKey] = makeOverlapPairKey(a.plan_key, b.plan_key);
			if (recordedSet.has(pairKey)) continue;

			const sim = computePlanSimilarity(a.plan, b.plan);
			if (sim.similarity < threshold) continue;
			if (
				isDismissalActive(
					dismissals.get(pairKey),
					a.plan.content_hash ?? null,
					b.plan.content_hash ?? null,
					sim.similarity,
					nowSecs,
				)
			) {
				continue;
			}

			candidates.push({
				pair_key: pairKey,
				plan_a: {
					plan_key: a.plan_key,
					repo_key: a.canonical_repo_key,
					path: a.plan.path.replace(/\\/g, "/"),
					title: a.plan.title,
					content_hash: a.plan.content_hash ?? null,
				},
				plan_b: {
					plan_key: b.plan_key,
					repo_key: b.canonical_repo_key,
					path: b.plan.path.replace(/\\/g, "/"),
					title: b.plan.title,
					content_hash: b.plan.content_hash ?? null,
				},
				similarity: sim.similarity,
				scope: sameRepo ? "same_repo" : "same_owner",
				matched_phases: sim.matched_phases,
			});
		}
	}

	candidates.sort((x, y) => y.similarity - x.similarity);
	return {
		threshold,
		total_candidates: candidates.length,
		candidates: candidates.slice(0, limit),
	};
}

export async function findSimilarPlans(
	env: Env,
	repoKey: string,
	relPath: string,
	minSimilarity = 0.35,
	limit = 10,
) {
	const [aliasMap, allPlans] = await Promise.all([
		loadRepoAliasMap(env),
		loadCanonicalPlansIndex(env),
	]);
	const canonical = resolveCanonicalRepoKey(repoKey, aliasMap);
	const normPath = relPath.replace(/\\/g, "/").trim().toLowerCase();
	const target = allPlans.find(
		(p) =>
			p.canonical_repo_key === canonical &&
			p.plan.path.replace(/\\/g, "/").trim().toLowerCase() === normPath,
	);
	if (!target) return { found: false, matches: [] };
	const targetOwner = repoOwner(canonical);

	const matches = allPlans
		.filter((other) => {
			if (other.plan_key === target.plan_key || other.plan.is_handoff) return false;
			if (other.repo.prep_summary?.counts_only || other.repo.prep_summary?.local_only) return false;
			return (
				other.canonical_repo_key === canonical ||
				(targetOwner.length > 0 && repoOwner(other.canonical_repo_key) === targetOwner)
			);
		})
		.map((other) => {
			const sim = computePlanSimilarity(target.plan, other.plan);
			return {
				plan_key: other.plan_key,
				repo_key: other.canonical_repo_key,
				repo_name: other.repo_name,
				path: other.plan.path.replace(/\\/g, "/"),
				title: other.plan.title,
				similarity: sim.similarity,
				matched_phases: sim.matched_phases,
			};
		})
		.filter((m) => m.similarity >= minSimilarity)
		.sort((a, b) => b.similarity - a.similarity)
		.slice(0, clampLimit(limit, 10, 50));

	return {
		found: true,
		target: {
			plan_key: target.plan_key,
			repo_key: canonical,
			path: target.plan.path.replace(/\\/g, "/"),
			title: target.plan.title,
		},
		matches,
	};
}
