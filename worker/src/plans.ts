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

export interface PlanMachineOccurrence {
	machine_id: string;
	open_tasks: number;
	done_tasks: number;
	modified_at: number;
	committed: boolean;
}

export interface DeduplicatedPlanItem {
	repo_key: string;
	repo_name: string;
	pinned: boolean;
	path: string;
	title: string | null;
	open_tasks: number;
	done_tasks: number;
	modified_at: number;
	committed: boolean;
	has_uncommitted: boolean;
	is_handoff: boolean;
	counts_differ: boolean;
	machines: string[];
	machine_details: PlanMachineOccurrence[];
}

export function planGroupKey(repoKey: string, path: string): string {
	return `${repoKey.trim().toLowerCase()}::${path.replace(/\\/g, "/").trim().toLowerCase()}`;
}

function toDisplayPath(path: string): string {
	return path.replace(/\\/g, "/").trim();
}

function pickPrimaryPlanEntry(items: PlanQueryItem[]): PlanQueryItem {
	const first = items[0];
	if (!first) {
		throw new Error("pickPrimaryPlanEntry called with empty list");
	}
	const uncommitted = items.filter((item) => !item.committed);
	if (uncommitted.length > 0) {
		const withTitle = uncommitted.filter((item) => item.title !== null);
		const pool = withTitle.length > 0 ? withTitle : uncommitted;
		return pool.reduce((best, cur) => {
			if (cur.modified_at !== best.modified_at) {
				return cur.modified_at > best.modified_at ? cur : best;
			}
			return cur.open_tasks > best.open_tasks ? cur : best;
		});
	}
	const newest = items.reduce((best, cur) => {
		if (cur.modified_at !== best.modified_at) {
			return cur.modified_at > best.modified_at ? cur : best;
		}
		return cur.open_tasks > best.open_tasks ? cur : best;
	});
	return newest;
}

export function deduplicatePlanItems(items: PlanQueryItem[]): DeduplicatedPlanItem[] {
	const buckets = new Map<string, Map<string, PlanQueryItem>>();

	for (const item of items) {
		const key = planGroupKey(item.repo_key, item.path);
		let byMachine = buckets.get(key);
		if (!byMachine) {
			byMachine = new Map<string, PlanQueryItem>();
			buckets.set(key, byMachine);
		}
		const prev = byMachine.get(item.machine_id);
		if (
			!prev ||
			item.modified_at > prev.modified_at ||
			(item.modified_at === prev.modified_at && item.open_tasks > prev.open_tasks)
		) {
			byMachine.set(item.machine_id, item);
		}
	}

	const grouped: DeduplicatedPlanItem[] = [];
	for (const byMachine of buckets.values()) {
		const entries = Array.from(byMachine.values());
		const primary = pickPrimaryPlanEntry(entries);
		const title = primary.title ?? entries.find((e) => e.title !== null)?.title ?? null;

		const machineDetails: PlanMachineOccurrence[] = entries
			.map((e) => ({
				machine_id: e.machine_id,
				open_tasks: e.open_tasks,
				done_tasks: e.done_tasks,
				modified_at: e.modified_at,
				committed: e.committed,
			}))
			.sort((a, b) => a.machine_id.localeCompare(b.machine_id));

		let openTasks = 0;
		let doneTasks = 0;
		let modifiedAt = 0;
		let pinned = false;
		let isHandoff = false;
		let hasUncommitted = false;

		for (const e of entries) {
			if (e.open_tasks > openTasks) openTasks = e.open_tasks;
			if (e.done_tasks > doneTasks) doneTasks = e.done_tasks;
			if (e.modified_at > modifiedAt) modifiedAt = e.modified_at;
			if (e.pinned) pinned = true;
			if (e.is_handoff) isHandoff = true;
			if (!e.committed) hasUncommitted = true;
		}

		const firstDetail = machineDetails[0];
		const countsDiffer =
			machineDetails.length > 1 &&
			firstDetail !== undefined &&
			machineDetails.some(
				(d) => d.open_tasks !== firstDetail.open_tasks || d.done_tasks !== firstDetail.done_tasks,
			);

		grouped.push({
			repo_key: primary.repo_key,
			repo_name: primary.repo_name,
			pinned,
			path: toDisplayPath(primary.path),
			title,
			open_tasks: openTasks,
			done_tasks: doneTasks,
			modified_at: modifiedAt,
			committed: !hasUncommitted,
			has_uncommitted: hasUncommitted,
			is_handoff: isHandoff,
			counts_differ: countsDiffer,
			machines: machineDetails.map((d) => d.machine_id),
			machine_details: machineDetails,
		});
	}

	grouped.sort((a, b) => {
		if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
		if (a.open_tasks !== b.open_tasks) return b.open_tasks - a.open_tasks;
		if (a.modified_at !== b.modified_at) return b.modified_at - a.modified_at;
		const byRepo = a.repo_name.localeCompare(b.repo_name);
		if (byRepo !== 0) return byRepo;
		return a.path.localeCompare(b.path);
	});

	return grouped;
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
		deduplicate?: boolean;
		limit?: number;
		cursor?: string;
	},
) {
	const limit = clampLimit(filters.limit, 50, 200);
	const offset = decodeOffsetCursor(filters.cursor);
	const includeHandoffs = filters.include_handoffs === true;
	const deduplicate = filters.deduplicate === true;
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
	const excludedHandoffKeys = new Set<string>();
	const matched: PlanQueryItem[] = [];

	for (const row of rows.results) {
		const pinned = isPinnedRepoKey(pinnedSet, row.repo_key);
		if (filters.pinned_only === true && !pinned) continue;
		const state = parseRepoStateJson(row.state_json);
		if (!state) continue;
		const plans = extractRepoPlans(state, toInt(row.scanned_at));
		for (const plan of plans) {
			if (plan.is_handoff && !includeHandoffs) {
				if (deduplicate) {
					excludedHandoffKeys.add(planGroupKey(row.repo_key, plan.path));
				} else {
					summary.handoffs_excluded += 1;
				}
				continue;
			}
			if (filters.committed !== undefined && plan.committed !== filters.committed) continue;
			if (!deduplicate) {
				if (filters.has_open_tasks === true && plan.open_tasks <= 0) continue;
				if (filters.has_open_tasks === false && plan.open_tasks > 0) continue;

				summary.total += 1;
				if (plan.open_tasks > 0) summary.with_open_tasks += 1;
				if (plan.committed) summary.committed += 1;
				else summary.uncommitted += 1;
			}

			matched.push({
				machine_id: row.machine_id,
				repo_key: row.repo_key,
				repo_name: row.name,
				pinned,
				...plan,
			});
		}
	}

	if (deduplicate) {
		const grouped = deduplicatePlanItems(matched).filter((g) => {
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
