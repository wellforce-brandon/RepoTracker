import type { Context } from "hono";
import { authenticateRead } from "./auth";
import { clampLimit, decodeOffsetCursor, encodeOffsetCursor, parseRepoStateJson } from "./db";
import { ToolRefusalError } from "./mcp_queries_overview";
import { isPinnedRepoKey, loadPinnedSet } from "./pins";
import { evaluatePlanPhases } from "./plan_phases";
import { inferPlanStatus } from "./plan_status";
import { loadMergedPrsByRepo, queryPlans } from "./plans";
import { type PlanQueryItem, pickPrimaryPlanEntry, toDisplayPath } from "./plans_dedup";
import { loadRepoAliasMap, resolveCanonicalRepoKey } from "./repo_identity";
import type { Env } from "./types";

export async function queryPlanProgress(
	env: Env,
	params: { repo_key: string; path: string; machine?: string; stale_days?: number },
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const result = await queryPlans(
		env,
		{
			repo_key: params.repo_key,
			machine: params.machine,
			include_handoffs: true,
			include_reference: true,
			stale_days: params.stale_days,
			deduplicate: false,
			limit: 200,
		},
		nowSecs,
	);

	const normTarget = params.path.replace(/\\/g, "/").trim().toLowerCase();
	const rawPlans = result.plans as PlanQueryItem[];
	const hits = rawPlans.filter(
		(p) => p.path.replace(/\\/g, "/").trim().toLowerCase() === normTarget,
	);
	if (hits.length === 0) {
		throw new ToolRefusalError(
			"not_found",
			`Plan '${params.path}' was not found in repository '${params.repo_key}'.`,
		);
	}

	const primary = pickPrimaryPlanEntry(hits);
	const phases = primary.evaluated_phases ?? [];
	const currentPhaseObj = primary.current_phase
		? (phases.find((p) => p.id === primary.current_phase?.id) ?? null)
		: null;
	const currentOpenItems = currentPhaseObj
		? currentPhaseObj.items.filter((i) => i.status === "incomplete" || i.status === "in_progress")
		: [];

	return {
		repo_key: primary.canonical_repo_key,
		repo_name: primary.repo_name,
		path: toDisplayPath(primary.path),
		title: primary.title,
		status: primary.status,
		status_source: primary.status_source,
		status_confidence: primary.status_confidence,
		phase_count: primary.phase_count ?? 0,
		completed_phases: primary.completed_phases ?? 0,
		percent_done: primary.percent_done ?? null,
		current_phase: primary.current_phase ?? null,
		current_phase_open_items: currentOpenItems,
		evidence_badge: primary.evidence_badge ?? null,
		phases,
		modified_at: primary.modified_at,
		committed: hits.every((h) => h.committed),
	};
}

export async function queryOpenPlanItems(
	env: Env,
	filters: {
		repo_key?: string;
		machine?: string;
		include_deferred?: boolean;
		pinned_only?: boolean;
		limit?: number;
		cursor?: string;
	},
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const limit = clampLimit(filters.limit, 50, 200);
	const offset = decodeOffsetCursor(filters.cursor);
	const includeDeferred = filters.include_deferred === true;

	const [pinnedSet, aliasMap] = await Promise.all([loadPinnedSet(env.DB), loadRepoAliasMap(env)]);
	const mergedPrMap = await loadMergedPrsByRepo(env.DB, aliasMap);
	const targetCanonical = filters.repo_key
		? resolveCanonicalRepoKey(filters.repo_key, aliasMap)
		: undefined;

	const where: string[] = [];
	const binds: unknown[] = [];
	if (filters.machine) {
		binds.push(filters.machine);
		where.push(`machine_id = ?${binds.length}`);
	}
	const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
	const rows = await env.DB.prepare(
		`SELECT machine_id, repo_key, name, state_json FROM latest_repo_state ${whereSql}
     ORDER BY name COLLATE NOCASE ASC, machine_id ASC`,
	)
		.bind(...binds)
		.all<{ machine_id: string; repo_key: string; name: string; state_json: string }>();

	// Deduplicate by canonical repo + plan path + phase + item text (keep newest machine copy)
	const dedup = new Map<
		string,
		{
			repo_key: string;
			repo_name: string;
			pinned: boolean;
			path: string;
			plan_title: string | null;
			phase_label: string;
			phase_title: string;
			text: string;
			status: string;
			source: string;
			confidence: number;
			likely_done_hint: boolean;
			modified_at: number;
		}
	>();

	for (const row of rows.results) {
		const canonicalKey = resolveCanonicalRepoKey(row.repo_key, aliasMap);
		if (targetCanonical && canonicalKey !== targetCanonical) continue;
		const pinned =
			isPinnedRepoKey(pinnedSet, row.repo_key) || isPinnedRepoKey(pinnedSet, canonicalKey);
		if (filters.pinned_only === true && !pinned) continue;

		const state = parseRepoStateJson(row.state_json);
		if (!state) continue;
		const mergedPrs = mergedPrMap.get(canonicalKey) ?? [];

		for (const plan of state.plans ?? []) {
			if (plan.is_handoff) continue;
			const inf = inferPlanStatus(plan, state, mergedPrs, nowSecs, 30);
			if (
				inf.status === "done" ||
				inf.status === "dropped" ||
				inf.status === "parked" ||
				inf.status === "superseded" ||
				inf.status === "reference"
			) {
				continue;
			}
			const progress = evaluatePlanPhases(plan, state, mergedPrs, inf);
			const normPath = toDisplayPath(plan.path);

			for (const phase of progress.phases) {
				if (!includeDeferred && (phase.status === "deferred" || phase.status === "ignored")) {
					continue;
				}
				if (phase.status === "complete") continue;
				for (const item of phase.items) {
					const isOpen = item.status === "incomplete" || item.status === "in_progress";
					const isDef = item.status === "deferred";
					if (!isOpen && !(includeDeferred && isDef)) continue;
					const key = `${canonicalKey}::${normPath.toLowerCase()}::${phase.label.toLowerCase()}::${item.text.toLowerCase()}`;
					const prev = dedup.get(key);
					if (!prev || plan.modified_at > prev.modified_at) {
						dedup.set(key, {
							repo_key: canonicalKey,
							repo_name: row.name,
							pinned,
							path: normPath,
							plan_title: plan.title,
							phase_label: phase.label,
							phase_title: phase.title,
							text: item.text,
							status: item.status,
							source: item.source,
							confidence: item.confidence,
							likely_done_hint: item.likely_done_hint,
							modified_at: plan.modified_at,
						});
					}
				}
			}
		}
	}

	const allItems = Array.from(dedup.values()).sort((a, b) => {
		if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
		if (a.status !== b.status) {
			if (a.status === "in_progress") return -1;
			if (b.status === "in_progress") return 1;
		}
		if (a.modified_at !== b.modified_at) return b.modified_at - a.modified_at;
		return a.path.localeCompare(b.path);
	});

	const slice = allItems.slice(offset, offset + limit);
	const hasMore = offset + limit < allItems.length;
	return {
		items: slice,
		total: allItems.length,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
	};
}

export async function handleGetPlanProgress(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const repoKey = c.req.query("repo_key")?.trim();
	const planPath = c.req.query("path")?.trim();
	const machine = c.req.query("machine")?.trim() || undefined;
	if (!repoKey || !planPath) {
		return c.json({ error: "repo_key and path query parameters are required" }, 400);
	}
	try {
		return c.json(await queryPlanProgress(c.env, { repo_key: repoKey, path: planPath, machine }));
	} catch (err) {
		if (err instanceof ToolRefusalError && err.code === "not_found") {
			return c.json({ error: err.message }, 404);
		}
		console.error("get_plan_progress_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}

export async function handleListOpenItems(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const repoKey = c.req.query("repo_key")?.trim() || undefined;
	const machine = c.req.query("machine")?.trim() || undefined;
	const includeDeferred =
		c.req.query("include_deferred") === "true" || c.req.query("include_deferred") === "1";
	const pinnedOnly = c.req.query("pinned_only") === "true" || c.req.query("pinned_only") === "1";
	const limit = clampLimit(c.req.query("limit"), 50, 200);
	const cursor = c.req.query("cursor")?.trim() || undefined;

	try {
		return c.json(
			await queryOpenPlanItems(c.env, {
				repo_key: repoKey,
				machine,
				include_deferred: includeDeferred,
				pinned_only: pinnedOnly,
				limit,
				cursor,
			}),
		);
	} catch (err) {
		console.error("list_open_items_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}
