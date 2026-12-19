import type { Context } from "hono";
import { authenticateRead } from "./auth";
import { isDismissalActive, loadDismissalsMap, makeOverlapPairKey } from "./plan_overlaps";
import { buildPlanTagKey, loadCanonicalPlansIndex } from "./plan_tags";
import { loadRepoAliasMap, resolveCanonicalRepoKey } from "./repo_identity";
import type { Env } from "./types";

export async function recordOverlap(
	env: Env,
	input: {
		plan_a_key?: string;
		plan_b_key?: string;
		repo_a?: string;
		path_a?: string;
		repo_b?: string;
		path_b?: string;
		relationship: string;
		similarity: number;
		reason?: string;
		matched_phases?: Array<{ phase_a: string; phase_b: string; similarity: number }>;
		source?: "ai" | "manual" | "heuristic";
		model?: string;
		hash_a?: string;
		hash_b?: string;
	},
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const allowedRel = new Set(["duplicate", "supersedes", "partial_overlap", "related"]);
	const rel = input.relationship.trim().toLowerCase();
	if (!allowedRel.has(rel)) {
		throw new Error(`Invalid relationship '${input.relationship}'.`);
	}
	const aliasMap = await loadRepoAliasMap(env);
	const keyA =
		input.plan_a_key?.trim().toLowerCase() ||
		(input.repo_a && input.path_a
			? buildPlanTagKey(resolveCanonicalRepoKey(input.repo_a, aliasMap), input.path_a)
			: "");
	const keyB =
		input.plan_b_key?.trim().toLowerCase() ||
		(input.repo_b && input.path_b
			? buildPlanTagKey(resolveCanonicalRepoKey(input.repo_b, aliasMap), input.path_b)
			: "");
	if (!keyA || !keyB || keyA === keyB) {
		throw new Error("Two distinct plans are required to record an overlap.");
	}
	const [pairKey, normA, normB] = makeOverlapPairKey(keyA, keyB);
	const sim = Math.max(0, Math.min(1, Number(input.similarity) || 0.85));

	await env.DB.prepare(
		`INSERT INTO plan_overlaps
     (pair_key, plan_a_key, plan_b_key, relationship, similarity, reason, matched_phases_json, source, model, hash_a, hash_b, status, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'active', CAST(?12 AS INTEGER), CAST(?12 AS INTEGER))
     ON CONFLICT(pair_key) DO UPDATE SET
       relationship = excluded.relationship,
       similarity = excluded.similarity,
       reason = COALESCE(excluded.reason, plan_overlaps.reason),
       matched_phases_json = COALESCE(excluded.matched_phases_json, plan_overlaps.matched_phases_json),
       source = excluded.source,
       model = COALESCE(excluded.model, plan_overlaps.model),
       hash_a = COALESCE(excluded.hash_a, plan_overlaps.hash_a),
       hash_b = COALESCE(excluded.hash_b, plan_overlaps.hash_b),
       status = 'active',
       updated_at = excluded.updated_at`,
	)
		.bind(
			pairKey,
			normA,
			normB,
			rel,
			sim,
			input.reason ?? null,
			input.matched_phases ? JSON.stringify(input.matched_phases) : null,
			input.source ?? "ai",
			input.model ?? null,
			input.hash_a ?? null,
			input.hash_b ?? null,
			nowSecs,
		)
		.run();

	return {
		recorded: true,
		pair_key: pairKey,
		plan_a_key: normA,
		plan_b_key: normB,
		relationship: rel,
		similarity: sim,
	};
}

export async function resolveOverlap(
	env: Env,
	input: {
		plan_a_key: string;
		plan_b_key: string;
		action: "not_duplicate" | "snooze" | "mark_superseded";
		snooze_days?: number;
		reason?: string;
		similarity?: number;
		hash_a?: string;
		hash_b?: string;
	},
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const [pairKey, normA, normB] = makeOverlapPairKey(input.plan_a_key, input.plan_b_key);
	if (input.action === "mark_superseded") {
		await env.DB.prepare(
			"UPDATE plan_overlaps SET status = 'superseded', updated_at = CAST(?1 AS INTEGER) WHERE pair_key = ?2",
		)
			.bind(nowSecs, pairKey)
			.run();
		return { resolved: true, pair_key: pairKey, action: "mark_superseded" };
	}

	const existing = await env.DB.prepare(
		"SELECT similarity, hash_a, hash_b FROM plan_overlaps WHERE pair_key = ?1",
	)
		.bind(pairKey)
		.first<{ similarity?: number; hash_a?: string | null; hash_b?: string | null }>();
	const kind = input.action === "snooze" ? "snoozed" : "not_duplicate";
	const snoozeUntil =
		kind === "snoozed"
			? nowSecs + Math.max(1, Math.min(365, input.snooze_days ?? 30)) * 86400
			: null;
	const simAtDismiss = input.similarity ?? existing?.similarity ?? 0.82;

	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO overlap_dismissals
       (pair_key, plan_a_key, plan_b_key, kind, snooze_until, reason, hash_a, hash_b, similarity_at_dismiss, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, CAST(?10 AS INTEGER), CAST(?10 AS INTEGER))
       ON CONFLICT(pair_key) DO UPDATE SET
         kind = excluded.kind,
         snooze_until = excluded.snooze_until,
         reason = COALESCE(excluded.reason, overlap_dismissals.reason),
         hash_a = COALESCE(excluded.hash_a, overlap_dismissals.hash_a),
         hash_b = COALESCE(excluded.hash_b, overlap_dismissals.hash_b),
         similarity_at_dismiss = excluded.similarity_at_dismiss,
         updated_at = excluded.updated_at`,
		).bind(
			pairKey,
			normA,
			normB,
			kind,
			snoozeUntil,
			input.reason ?? null,
			input.hash_a ?? existing?.hash_a ?? null,
			input.hash_b ?? existing?.hash_b ?? null,
			simAtDismiss,
			nowSecs,
		),
		env.DB.prepare(
			"UPDATE plan_overlaps SET status = 'resolved', updated_at = CAST(?1 AS INTEGER) WHERE pair_key = ?2",
		).bind(nowSecs, pairKey),
	]);

	return { resolved: true, pair_key: pairKey, action: input.action, snooze_until: snoozeUntil };
}

export async function listOverlaps(
	env: Env,
	filters: { repo_key?: string } = {},
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const [aliasMap, allPlans, dismissals, rows] = await Promise.all([
		loadRepoAliasMap(env),
		loadCanonicalPlansIndex(env),
		loadDismissalsMap(env.DB),
		env.DB.prepare("SELECT * FROM plan_overlaps WHERE status = 'active' ORDER BY similarity DESC")
			.all<Record<string, unknown>>()
			.catch(() => ({ results: [] as Record<string, unknown>[] })),
	]);
	const targetRepo = filters.repo_key
		? resolveCanonicalRepoKey(filters.repo_key, aliasMap)
		: undefined;
	const planMap = new Map(allPlans.map((p) => [p.plan_key, p]));

	const activePairs = rows.results
		.map((r) => {
			let matchedPhases: Array<{ phase_a: string; phase_b: string; similarity: number }> = [];
			try {
				if (typeof r.matched_phases_json === "string") {
					matchedPhases = JSON.parse(r.matched_phases_json);
				}
			} catch {
				// ignore
			}
			return {
				pair_key: String(r.pair_key ?? ""),
				plan_a_key: String(r.plan_a_key ?? ""),
				plan_b_key: String(r.plan_b_key ?? ""),
				relationship: String(r.relationship ?? "partial_overlap"),
				similarity: typeof r.similarity === "number" ? r.similarity : 0.82,
				reason: r.reason ? String(r.reason) : null,
				source: String(r.source ?? "ai"),
				matched_phases: matchedPhases,
			};
		})
		.filter((p) => {
			const a = planMap.get(p.plan_a_key);
			const b = planMap.get(p.plan_b_key);
			if (
				targetRepo &&
				a?.canonical_repo_key !== targetRepo &&
				b?.canonical_repo_key !== targetRepo
			) {
				return false;
			}
			return !isDismissalActive(
				dismissals.get(p.pair_key),
				a?.plan.content_hash ?? null,
				b?.plan.content_hash ?? null,
				p.similarity,
				nowSecs,
			);
		});

	const adj = new Map<string, Set<string>>();
	for (const p of activePairs) {
		if (!adj.has(p.plan_a_key)) adj.set(p.plan_a_key, new Set());
		if (!adj.has(p.plan_b_key)) adj.set(p.plan_b_key, new Set());
		adj.get(p.plan_a_key)?.add(p.plan_b_key);
		adj.get(p.plan_b_key)?.add(p.plan_a_key);
	}

	const visited = new Set<string>();
	const clusters: Array<{
		cluster_id: string;
		badge: "Likely superseded" | "Potential overlap";
		max_similarity: number;
		members: Array<{
			plan_key: string;
			repo_key: string;
			repo_name: string;
			path: string;
			title: string | null;
			modified_at: number;
			open_tasks: number;
			done_tasks: number;
			status: string;
			open_task_items: string[];
			phases: Array<{ id: string; label: string; title: string }>;
		}>;
		pairs: typeof activePairs;
	}> = [];

	for (const node of adj.keys()) {
		if (visited.has(node)) continue;
		const comp: string[] = [];
		const stack = [node];
		visited.add(node);
		while (stack.length > 0) {
			const cur = stack.pop();
			if (!cur) continue;
			comp.push(cur);
			for (const nxt of adj.get(cur) ?? []) {
				if (!visited.has(nxt)) {
					visited.add(nxt);
					stack.push(nxt);
				}
			}
		}
		comp.sort();
		const compSet = new Set(comp);
		const pairs = activePairs.filter((p) => compSet.has(p.plan_a_key) && compSet.has(p.plan_b_key));
		const maxSim = Math.max(...pairs.map((p) => p.similarity), 0);
		const isSuperseded = pairs.some(
			(p) =>
				p.relationship === "supersedes" || (p.relationship === "duplicate" && p.similarity >= 0.85),
		);
		const members = comp
			.map((pk) => {
				const entry = planMap.get(pk);
				return {
					plan_key: pk,
					repo_key: entry?.canonical_repo_key ?? pk.split("::")[0] ?? "",
					repo_name: entry?.repo_name ?? pk.split("::")[0] ?? "",
					path: entry ? entry.plan.path.replace(/\\/g, "/") : (pk.split("::")[1] ?? pk),
					title: entry?.plan.title ?? null,
					modified_at: entry?.plan.modified_at ?? 0,
					open_tasks: entry?.plan.open_tasks ?? 0,
					done_tasks: entry?.plan.done_tasks ?? 0,
					status: entry?.plan.frontmatter_status ?? "active",
					open_task_items: entry?.plan.open_task_items ?? [],
					phases: (entry?.plan.phases ?? []).map((ph) => ({
						id: ph.id,
						label: ph.label,
						title: ph.title,
					})),
				};
			})
			.sort((a, b) => b.modified_at - a.modified_at);

		clusters.push({
			cluster_id: `cluster_${clusters.length + 1}_${comp[0]?.slice(0, 24) ?? "x"}`,
			badge: isSuperseded ? "Likely superseded" : "Potential overlap",
			max_similarity: maxSim,
			members,
			pairs,
		});
	}

	clusters.sort((a, b) => b.max_similarity - a.max_similarity);
	return {
		cluster_count: clusters.length,
		pair_count: activePairs.length,
		clusters,
	};
}

export async function getOverlapCluster(env: Env, clusterId: string) {
	const all = await listOverlaps(env);
	return all.clusters.find((c) => c.cluster_id === clusterId) ?? null;
}

export async function handleListOverlaps(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) return c.json({ error: "Unauthorized" }, 401);
	const repoKey = c.req.query("repo_key")?.trim() || undefined;
	return c.json(await listOverlaps(c.env, { repo_key: repoKey }));
}

export async function handleResolveOverlap(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) return c.json({ error: "Unauthorized" }, 401);
	let body: Record<string, unknown>;
	try {
		body = (await c.req.json()) as Record<string, unknown>;
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}
	const planAKey = typeof body.plan_a_key === "string" ? body.plan_a_key.trim() : "";
	const planBKey = typeof body.plan_b_key === "string" ? body.plan_b_key.trim() : "";
	const action = String(body.action ?? "").trim();
	if (!planAKey || !planBKey) {
		return c.json({ error: "plan_a_key and plan_b_key are required" }, 400);
	}
	if (action !== "not_duplicate" && action !== "snooze" && action !== "mark_superseded") {
		return c.json(
			{ error: "Invalid action. Expected not_duplicate, snooze, or mark_superseded." },
			400,
		);
	}
	return c.json(
		await resolveOverlap(c.env, {
			plan_a_key: planAKey,
			plan_b_key: planBKey,
			action,
			snooze_days: typeof body.snooze_days === "number" ? body.snooze_days : undefined,
			reason: typeof body.reason === "string" ? body.reason : undefined,
		}),
	);
}
