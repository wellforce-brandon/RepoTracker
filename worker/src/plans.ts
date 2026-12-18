import type { Context } from "hono";
import { authenticateRead } from "./auth";
import {
	clampLimit,
	decodeOffsetCursor,
	encodeOffsetCursor,
	parseRepoStateJson,
	toInt,
} from "./db";
import { isPinnedRepoKey, loadPinnedSet } from "./pins";
import type { Env, PlanEntry, RepoState } from "./types";

export interface PlanQueryItem extends PlanEntry {
	machine_id: string;
	repo_key: string;
	repo_name: string;
	pinned: boolean;
}

function extractRepoPlans(state: RepoState, fallbackModifiedAt: number): PlanEntry[] {
	if (Array.isArray(state.plans) && state.plans.length > 0) {
		return state.plans;
	}
	// Fallback for pre-1.16.0 snapshots that only reported uncommitted plan_files.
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
			modified_at: state.working_tree.latest_dirty_mtime ?? fallbackModifiedAt,
			committed: false,
			is_handoff: lower.startsWith("tasks/handoffs/") || lower.startsWith("plans/handoffs/"),
		};
	});
}

export async function queryPlans(
	env: Env,
	filters: {
		machine?: string;
		repo_key?: string;
		committed?: boolean;
		has_open_tasks?: boolean;
		include_handoffs?: boolean;
		pinned_only?: boolean;
		limit?: number;
		cursor?: string;
	},
) {
	const limit = clampLimit(filters.limit, 50, 200);
	const offset = decodeOffsetCursor(filters.cursor);
	const includeHandoffs = filters.include_handoffs === true;
	const pinnedSet = await loadPinnedSet(env.DB);

	const where: string[] = [];
	const binds: unknown[] = [];
	if (filters.machine) {
		binds.push(filters.machine);
		where.push(`machine_id = ?${binds.length}`);
	}
	if (filters.repo_key) {
		binds.push(filters.repo_key);
		where.push(`repo_key = ?${binds.length}`);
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
	};
	const matched: PlanQueryItem[] = [];

	for (const row of rows.results) {
		const pinned = isPinnedRepoKey(pinnedSet, row.repo_key);
		if (filters.pinned_only === true && !pinned) continue;
		const state = parseRepoStateJson(row.state_json);
		if (!state) continue;
		const plans = extractRepoPlans(state, toInt(row.scanned_at));
		for (const plan of plans) {
			if (plan.is_handoff && !includeHandoffs) {
				summary.handoffs_excluded += 1;
				continue;
			}
			if (filters.committed !== undefined && plan.committed !== filters.committed) continue;
			if (filters.has_open_tasks === true && plan.open_tasks <= 0) continue;
			if (filters.has_open_tasks === false && plan.open_tasks > 0) continue;

			summary.total += 1;
			if (plan.open_tasks > 0) summary.with_open_tasks += 1;
			if (plan.committed) summary.committed += 1;
			else summary.uncommitted += 1;

			matched.push({
				machine_id: row.machine_id,
				repo_key: row.repo_key,
				repo_name: row.name,
				pinned,
				...plan,
			});
		}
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
	const pinnedOnly = c.req.query("pinned_only") === "true" || c.req.query("pinned_only") === "1";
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
				pinned_only: pinnedOnly,
				limit,
				cursor,
			}),
		);
	} catch (err) {
		console.error("list_plans_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}
