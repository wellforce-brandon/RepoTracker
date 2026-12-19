import { loadActiveSnoozeMap } from "./attention_snooze";
import { clampLimit, toInt, toNullableInt } from "./db";
import { isPinnedRepoKey, loadPinnedSet } from "./pins";
import type { Env } from "./types";

export interface PlanChangeEvent {
	event_type: string;
	machine_id: string;
	repo_key: string;
	plan_path: string;
	title: string | null;
	detail: string | null;
	occurred_at: number;
	pinned: boolean;
}

export interface AttentionChangeItem {
	item_key: string;
	kind: string;
	machine_id: string;
	repo_key: string;
	ref_name: string | null;
	severity: number;
	age_secs: number;
	reason: string;
	computed_at: number;
	first_seen_at: number;
	resolved_at: number | null;
	pinned: boolean;
}

export async function queryAttentionChanges(
	env: Env,
	filters: {
		since: number;
		machine?: string;
		pinned_only?: boolean;
		limit?: number;
	},
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{
	since: number;
	appeared: AttentionChangeItem[];
	resolved: AttentionChangeItem[];
	appeared_count: number;
	resolved_count: number;
	plan_events: PlanChangeEvent[];
	plan_events_count: number;
	server_time: number;
}> {
	const since = Math.max(0, Math.trunc(filters.since));
	const limit = clampLimit(filters.limit, 50, 200);
	const pinnedSet = await loadPinnedSet(env.DB);
	const snoozeMap = await loadActiveSnoozeMap(env.DB, nowSecs);
	const machine = filters.machine?.trim() || null;

	const appearedWhere = [
		"resolved_at IS NULL",
		"COALESCE(first_seen_at, computed_at) >= CAST(?1 AS INTEGER)",
	];
	const appearedBinds: unknown[] = [since];
	if (machine) {
		appearedBinds.push(machine);
		appearedWhere.push(`machine_id = ?${appearedBinds.length}`);
	}

	const resolvedWhere = ["resolved_at IS NOT NULL", "resolved_at >= CAST(?1 AS INTEGER)"];
	const resolvedBinds: unknown[] = [since];
	if (machine) {
		resolvedBinds.push(machine);
		resolvedWhere.push(`machine_id = ?${resolvedBinds.length}`);
	}

	const [appearedRes, resolvedRes] = await Promise.all([
		env.DB.prepare(
			`SELECT * FROM attention_items
       WHERE ${appearedWhere.join(" AND ")}
       ORDER BY COALESCE(first_seen_at, computed_at) DESC, severity DESC, item_key ASC`,
		)
			.bind(...appearedBinds)
			.all<Record<string, unknown>>(),
		env.DB.prepare(
			`SELECT * FROM attention_items
       WHERE ${resolvedWhere.join(" AND ")}
       ORDER BY resolved_at DESC, severity DESC, item_key ASC`,
		)
			.bind(...resolvedBinds)
			.all<Record<string, unknown>>(),
	]);

	const mapRow = (r: Record<string, unknown>): AttentionChangeItem => {
		const repoKey = String(r.repo_key ?? "");
		const computedAt = toInt(r.computed_at);
		return {
			item_key: String(r.item_key ?? ""),
			kind: String(r.kind ?? ""),
			machine_id: String(r.machine_id ?? ""),
			repo_key: repoKey,
			ref_name: r.ref_name ? String(r.ref_name) : null,
			severity: toInt(r.severity),
			age_secs: toInt(r.age_secs),
			reason: String(r.reason ?? ""),
			computed_at: computedAt,
			first_seen_at: toInt(r.first_seen_at, computedAt),
			resolved_at: toNullableInt(r.resolved_at),
			pinned: isPinnedRepoKey(pinnedSet, repoKey),
		};
	};

	const appearedAll = appearedRes.results
		.map(mapRow)
		.filter((item) => !snoozeMap.has(item.item_key))
		.filter((item) => (filters.pinned_only === true ? item.pinned : true));
	const resolvedAll = resolvedRes.results
		.map(mapRow)
		.filter((item) => (filters.pinned_only === true ? item.pinned : true));

	let planEventsAll: PlanChangeEvent[] = [];
	try {
		const peWhere = ["occurred_at >= CAST(?1 AS INTEGER)"];
		const peBinds: unknown[] = [since];
		if (machine) {
			peBinds.push(machine);
			peWhere.push(`machine_id = ?${peBinds.length}`);
		}
		const peRes = await env.DB.prepare(
			`SELECT event_type, machine_id, repo_key, plan_path, title, detail, occurred_at
       FROM plan_events
       WHERE ${peWhere.join(" AND ")}
       ORDER BY occurred_at DESC, id DESC`,
		)
			.bind(...peBinds)
			.all<Record<string, unknown>>();
		planEventsAll = peRes.results
			.map((r) => {
				const repoKey = String(r.repo_key ?? "");
				return {
					event_type: String(r.event_type ?? ""),
					machine_id: String(r.machine_id ?? ""),
					repo_key: repoKey,
					plan_path: String(r.plan_path ?? ""),
					title: r.title ? String(r.title) : null,
					detail: r.detail ? String(r.detail) : null,
					occurred_at: toInt(r.occurred_at),
					pinned: isPinnedRepoKey(pinnedSet, repoKey),
				};
			})
			.filter((ev) => (filters.pinned_only === true ? ev.pinned : true));
	} catch {
		// Gracefully ignore if migration 0009 is not applied yet
	}

	return {
		since,
		appeared: appearedAll.slice(0, limit),
		resolved: resolvedAll.slice(0, limit),
		appeared_count: appearedAll.length,
		resolved_count: resolvedAll.length,
		plan_events: planEventsAll.slice(0, limit),
		plan_events_count: planEventsAll.length,
		server_time: nowSecs,
	};
}
