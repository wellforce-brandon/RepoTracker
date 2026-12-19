import type { Context } from "hono";
import { authenticateRead } from "./auth";
import {
	clampLimit,
	decodeOffsetCursor,
	encodeOffsetCursor,
	parseRepoStateJson,
	toInt,
} from "./db";
import { ToolRefusalError } from "./mcp_queries_overview";
import { isPinnedRepoKey, loadPinnedSet } from "./pins";
import { evaluatePlanPhases } from "./plan_phases";
import { extractPlanFamily, inferPlanStatus } from "./plan_status";
import {
	buildPlanTagKey,
	loadPlanTagMaps,
	normalizeTagSlug,
	resolveEffectivePlanTags,
} from "./plan_tags";
import {
	deduplicatePlanItems,
	type PlanQueryItem,
	pickPrimaryPlanEntry,
	planGroupKey,
	toDisplayPath,
} from "./plans_dedup";
import { loadRepoAliasMap, resolveCanonicalRepoKey } from "./repo_identity";
import type { Env, MergedPullRequestRow, PlanEntry, RepoState } from "./types";

export type { DeduplicatedPlanItem, PlanMachineOccurrence, PlanQueryItem } from "./plans_dedup";
export { deduplicatePlanItems, planGroupKey } from "./plans_dedup";

function extractRepoPlans(state: RepoState, fallbackModifiedAt: number): PlanEntry[] {
	if (Array.isArray(state.plans) && state.plans.length > 0) {
		return state.plans;
	}
	return (state.working_tree.plan_files ?? []).map((p) => {
		const norm = p.replace(/\\/g, "/");
		const lower = norm.toLowerCase();
		const file = norm.split("/").pop() ?? norm;
		const stem = file.replace(/\.md$/i, "").replace(/[-_]+/g, " ").trim();
		return {
			path: norm,
			title: stem || file,
			open_tasks: 0,
			done_tasks: 0,
			partial_tasks: 0,
			modified_at: state.working_tree.latest_dirty_mtime ?? fallbackModifiedAt,
			committed: false,
			is_handoff: lower.startsWith("tasks/handoffs/") || lower.startsWith("plans/handoffs/"),
		};
	});
}

export async function loadMergedPrsByRepo(
	db: D1Database,
	aliasMap: ReadonlyMap<string, string>,
): Promise<Map<string, MergedPullRequestRow[]>> {
	const map = new Map<string, MergedPullRequestRow[]>();
	try {
		const rows = await db
			.prepare("SELECT * FROM merged_pull_requests ORDER BY merged_at DESC")
			.all<Record<string, unknown>>();
		for (const r of rows.results) {
			const canonical = resolveCanonicalRepoKey(String(r.repo_key ?? ""), aliasMap);
			const list = map.get(canonical) ?? [];
			list.push({
				repo_key: canonical,
				pr_number: toInt(r.pr_number),
				title: String(r.title ?? ""),
				head_ref_name: r.head_ref_name ? String(r.head_ref_name) : null,
				merged_at: toInt(r.merged_at),
				url: String(r.url ?? ""),
				synced_at: toInt(r.synced_at),
			});
			map.set(canonical, list);
		}
	} catch {
		// Gracefully ignore if migration 0009 is not applied yet
	}
	return map;
}

export async function queryPlans(
	env: Env,
	filters: {
		machine?: string;
		repo_key?: string;
		committed?: boolean;
		has_open_tasks?: boolean;
		include_handoffs?: boolean;
		include_reference?: boolean;
		status?: string;
		tag?: string;
		needs_review?: boolean;
		stale_days?: number;
		stuck_in_phase_days?: number;
		pinned_only?: boolean;
		deduplicate?: boolean;
		group_families?: boolean;
		limit?: number;
		cursor?: string;
	},
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const limit = clampLimit(filters.limit, 50, 200);
	const offset = decodeOffsetCursor(filters.cursor);
	const statusFilter = filters.status?.trim().toLowerCase() || undefined;
	const includeHandoffs = filters.include_handoffs === true || statusFilter === "reference";
	const includeReference =
		filters.include_reference === true || includeHandoffs || statusFilter === "reference";
	const staleDays = Math.max(1, Math.min(365, filters.stale_days ?? 30));
	const stuckInPhaseDays =
		filters.stuck_in_phase_days !== undefined && filters.stuck_in_phase_days > 0
			? Math.min(365, filters.stuck_in_phase_days)
			: undefined;
	const deduplicate = filters.deduplicate === true;
	const groupFamilies = filters.group_families !== false;

	const [pinnedSet, aliasMap, tagMaps] = await Promise.all([
		loadPinnedSet(env.DB),
		loadRepoAliasMap(env),
		loadPlanTagMaps(env.DB),
	]);
	const tagFilter = filters.tag ? normalizeTagSlug(filters.tag) : undefined;
	const mergedPrMap = await loadMergedPrsByRepo(env.DB, aliasMap);
	const targetCanonicalRepo = filters.repo_key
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
		`SELECT machine_id, repo_key, name, scanned_at, state_json
     FROM latest_repo_state ${whereSql}
     ORDER BY name COLLATE NOCASE ASC, machine_id ASC`,
	)
		.bind(...binds)
		.all<{
			machine_id: string;
			repo_key: string;
			name: string;
			scanned_at: unknown;
			state_json: string;
		}>();

	const summary = {
		total: 0,
		with_open_tasks: 0,
		uncommitted: 0,
		committed: 0,
		handoffs_excluded: 0,
		reference_excluded: 0,
	};
	const excludedHandoffKeys = new Set<string>();
	const excludedRefKeys = new Set<string>();
	const matched: PlanQueryItem[] = [];

	for (const row of rows.results) {
		const canonicalKey = resolveCanonicalRepoKey(row.repo_key, aliasMap);
		if (targetCanonicalRepo && canonicalKey !== targetCanonicalRepo) continue;
		const pinned =
			isPinnedRepoKey(pinnedSet, row.repo_key) || isPinnedRepoKey(pinnedSet, canonicalKey);
		if (filters.pinned_only === true && !pinned) continue;

		const state = parseRepoStateJson(row.state_json);
		if (!state) continue;
		const mergedPrs = mergedPrMap.get(canonicalKey) ?? [];
		const plans = extractRepoPlans(state, toInt(row.scanned_at));

		for (const plan of plans) {
			const inf = inferPlanStatus(plan, state, mergedPrs, nowSecs, staleDays);
			const fam = extractPlanFamily(plan.path);
			const phaseProgress = evaluatePlanPhases(plan, state, mergedPrs, inf);
			const pKey = buildPlanTagKey(canonicalKey, plan.path, plan.plan_id);
			const tagInfo = resolveEffectivePlanTags(plan, pKey, tagMaps);
			const effectiveStatus = tagInfo.status_override ?? inf.status;

			if (plan.is_handoff && !includeHandoffs) {
				if (deduplicate) excludedHandoffKeys.add(planGroupKey(canonicalKey, plan.path));
				else summary.handoffs_excluded += 1;
				continue;
			}
			if (effectiveStatus === "reference" && !includeReference) {
				if (deduplicate) excludedRefKeys.add(planGroupKey(canonicalKey, plan.path));
				else summary.reference_excluded += 1;
				continue;
			}
			if (filters.committed !== undefined && plan.committed !== filters.committed) continue;

			const item: PlanQueryItem = {
				machine_id: row.machine_id,
				repo_key: canonicalKey,
				canonical_repo_key: canonicalKey,
				repo_name: row.name,
				pinned,
				...plan,
				partial_tasks: plan.partial_tasks ?? 0,
				status: effectiveStatus,
				status_source: tagInfo.status_override ? "status_line" : inf.status_source,
				status_confidence: tagInfo.status_override ? 0.95 : inf.status_confidence,
				linked_branch: inf.linked_branch,
				linked_pr: inf.linked_pr,
				family_slug: fam.family_slug,
				family_role: fam.role,
				plans_truncated: Boolean(state.plans_truncated),
				phase_count: phaseProgress.phase_count,
				completed_phases: phaseProgress.completed_phases,
				percent_done: phaseProgress.percent_done,
				current_phase: phaseProgress.current_phase,
				evidence_badge: phaseProgress.evidence_badge,
				evaluated_phases: phaseProgress.phases,
				tags: tagInfo.tags,
				tag_source: tagInfo.tag_source,
				needs_review: tagInfo.needs_review,
			};

			if (!deduplicate) {
				if (statusFilter && item.status !== statusFilter) continue;
				if (tagFilter && !tagInfo.tags.includes(tagFilter)) continue;
				if (filters.needs_review === true && !tagInfo.needs_review) continue;
				if (
					stuckInPhaseDays !== undefined &&
					(!item.current_phase ||
						item.modified_at <= 0 ||
						nowSecs - item.modified_at < stuckInPhaseDays * 86400)
				) {
					continue;
				}
				if (filters.has_open_tasks === true && item.open_tasks <= 0) continue;
				if (filters.has_open_tasks === false && item.open_tasks > 0) continue;

				summary.total += 1;
				if (item.open_tasks > 0) summary.with_open_tasks += 1;
				if (item.committed) summary.committed += 1;
				else summary.uncommitted += 1;
			}

			matched.push(item);
		}
	}

	if (deduplicate) {
		const grouped = deduplicatePlanItems(matched, groupFamilies).filter((g) => {
			if (statusFilter && g.status !== statusFilter) return false;
			if (tagFilter && !g.tags.includes(tagFilter)) return false;
			if (filters.needs_review === true && !g.needs_review) return false;
			if (
				stuckInPhaseDays !== undefined &&
				(!g.current_phase ||
					g.modified_at <= 0 ||
					nowSecs - g.modified_at < stuckInPhaseDays * 86400)
			) {
				return false;
			}
			if (filters.has_open_tasks === true && g.open_tasks <= 0) return false;
			if (filters.has_open_tasks === false && g.open_tasks > 0) return false;
			return true;
		});

		const dedupSummary = {
			total: grouped.length,
			with_open_tasks: 0,
			uncommitted: 0,
			committed: 0,
			handoffs_excluded: excludedHandoffKeys.size,
			reference_excluded: excludedRefKeys.size,
			raw_machine_entries: 0,
		};
		for (const g of grouped) {
			if (g.open_tasks > 0) dedupSummary.with_open_tasks += 1;
			if (g.has_uncommitted) dedupSummary.uncommitted += 1;
			else dedupSummary.committed += 1;
			dedupSummary.raw_machine_entries += g.machine_details.length;
		}

		const slice = grouped.slice(offset, offset + limit);
		const hasMore = offset + limit < grouped.length;
		return {
			plans: slice,
			deduplicated: true,
			summary: dedupSummary,
			next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
		};
	}

	matched.sort((a, b) => {
		if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
		if (a.open_tasks !== b.open_tasks) return b.open_tasks - a.open_tasks;
		if (a.modified_at !== b.modified_at) return b.modified_at - a.modified_at;
		return a.path.localeCompare(b.path);
	});

	const slice = matched.slice(offset, offset + limit);
	const hasMore = offset + limit < matched.length;
	return {
		plans: slice,
		summary,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
	};
}

export async function queryPlanDetail(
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
	const sameFamily = rawPlans.filter(
		(p) =>
			p.family_slug === primary.family_slug && p.canonical_repo_key === primary.canonical_repo_key,
	);
	const familyDedup = deduplicatePlanItems(sameFamily, true)[0];

	return {
		repo_key: primary.canonical_repo_key,
		repo_name: primary.repo_name,
		path: toDisplayPath(primary.path),
		title: primary.title,
		status: primary.status,
		status_source: primary.status_source,
		status_confidence: primary.status_confidence,
		frontmatter_status: primary.frontmatter_status ?? null,
		body_status: primary.body_status ?? null,
		frontmatter_branch: primary.frontmatter_branch ?? null,
		plan_id: primary.plan_id ?? null,
		linked_branch: primary.linked_branch,
		linked_pr: primary.linked_pr,
		source_branch: primary.source_branch ?? null,
		source_worktree: primary.source_worktree ?? null,
		open_tasks: primary.open_tasks,
		done_tasks: primary.done_tasks,
		partial_tasks: primary.partial_tasks ?? 0,
		unchecked_items: primary.open_task_items ?? [],
		modified_at: primary.modified_at,
		committed: hits.every((h) => h.committed),
		is_handoff: primary.is_handoff,
		family_slug: primary.family_slug,
		family_members: familyDedup?.family_members ?? [],
		machines: hits.map((h) => ({
			machine_id: h.machine_id,
			open_tasks: h.open_tasks,
			done_tasks: h.done_tasks,
			partial_tasks: h.partial_tasks ?? 0,
			modified_at: h.modified_at,
			committed: h.committed,
			status: h.status,
		})),
	};
}

export async function handleListPlans(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}

	const machine = c.req.query("machine")?.trim() || undefined;
	const repoKey = c.req.query("repo_key")?.trim() || undefined;
	const committedRaw = c.req.query("committed");
	const committed =
		committedRaw === "true" || committedRaw === "1"
			? true
			: committedRaw === "false" || committedRaw === "0"
				? false
				: undefined;
	const openRaw = c.req.query("has_open_tasks");
	const hasOpenTasks =
		openRaw === "true" || openRaw === "1"
			? true
			: openRaw === "false" || openRaw === "0"
				? false
				: undefined;
	const includeHandoffs =
		c.req.query("include_handoffs") === "true" || c.req.query("include_handoffs") === "1";
	const includeReference =
		c.req.query("include_reference") === "true" || c.req.query("include_reference") === "1";
	const status = c.req.query("status")?.trim() || undefined;
	const tag = c.req.query("tag")?.trim() || undefined;
	const needsReview = c.req.query("needs_review") === "true" || c.req.query("needs_review") === "1";
	const staleDaysRaw = c.req.query("stale_days");
	const staleDays = staleDaysRaw ? Number.parseInt(staleDaysRaw, 10) : undefined;
	const stuckRaw = c.req.query("stuck_in_phase_days");
	const stuckInPhaseDays = stuckRaw ? Number.parseInt(stuckRaw, 10) : undefined;
	const pinnedOnly = c.req.query("pinned_only") === "true" || c.req.query("pinned_only") === "1";
	const deduplicate = c.req.query("deduplicate") === "true" || c.req.query("deduplicate") === "1";
	const limit = clampLimit(c.req.query("limit"), 50, 200);
	const cursor = c.req.query("cursor")?.trim() || undefined;

	try {
		return c.json(
			await queryPlans(c.env, {
				machine,
				repo_key: repoKey,
				committed,
				has_open_tasks: hasOpenTasks,
				include_handoffs: includeHandoffs,
				include_reference: includeReference,
				status,
				tag,
				needs_review: needsReview || undefined,
				stale_days: Number.isFinite(staleDays) ? staleDays : undefined,
				stuck_in_phase_days: Number.isFinite(stuckInPhaseDays) ? stuckInPhaseDays : undefined,
				pinned_only: pinnedOnly,
				deduplicate,
				limit,
				cursor,
			}),
		);
	} catch (err) {
		console.error("list_plans_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}

export async function handleGetPlanDetail(c: Context<{ Bindings: Env }>): Promise<Response> {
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
		return c.json(await queryPlanDetail(c.env, { repo_key: repoKey, path: planPath, machine }));
	} catch (err) {
		if (err instanceof ToolRefusalError && err.code === "not_found") {
			return c.json({ error: err.message }, 404);
		}
		console.error("get_plan_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}
