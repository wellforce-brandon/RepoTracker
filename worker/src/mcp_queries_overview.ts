import { loadThresholds } from "./attention";
import { listMachineAuthSummary } from "./auth";
import {
	clampLimit,
	decodeOffsetCursor,
	encodeOffsetCursor,
	parseRepoStateJson,
	toInt,
	toNullableInt,
} from "./db";
import { AGENT_ONLINE_WINDOW_SECS } from "./jobs";
import type { Env } from "./types";

export class ToolRefusalError extends Error {
	readonly code: string;
	readonly hint?: string;

	constructor(code: string, message: string, hint?: string) {
		super(message);
		this.name = "ToolRefusalError";
		this.code = code;
		this.hint = hint;
	}
}

export async function queryMachines(env: Env, limitRaw: unknown, cursorRaw: unknown) {
	const limit = clampLimit(limitRaw, 25, 100);
	const offset = decodeOffsetCursor(cursorRaw);
	const nowSecs = Math.floor(Date.now() / 1000);
	const defaultInterval = toInt(env.DEFAULT_SCAN_INTERVAL_SECS, 1800);
	const thresholds = await loadThresholds(env.DB, defaultInterval);
	const authSummaryMap = await listMachineAuthSummary(env);

	const rows = await env.DB.prepare(
		`SELECT * FROM machines ORDER BY machine_id ASC
     LIMIT CAST(?1 AS INTEGER) OFFSET CAST(?2 AS INTEGER)`,
	)
		.bind(limit + 1, offset)
		.all<Record<string, unknown>>();

	const hasMore = rows.results.length > limit;
	const machines = rows.results.slice(0, limit).map((m) => {
		const machineId = String(m.machine_id ?? "");
		const lastSeen = toInt(m.last_seen_at);
		const interval = Math.max(60, toInt(m.scan_interval_secs, defaultInterval));
		const ageSecs = Math.max(0, nowSecs - lastSeen);
		const authInfo = authSummaryMap.get(machineId);
		const agentLastSeen = toNullableInt(m.agent_last_seen_at);
		const agentOnline =
			agentLastSeen !== null && Math.max(0, nowSecs - agentLastSeen) <= AGENT_ONLINE_WINDOW_SECS;
		return {
			machine_id: machineId,
			display_name: String(m.display_name ?? ""),
			os: String(m.os ?? ""),
			git_version: m.git_version ? String(m.git_version) : null,
			app_version: String(m.app_version ?? ""),
			last_seen_at: lastSeen,
			age_secs: ageSecs,
			stale: ageSecs > interval * thresholds.stale_machine_intervals,
			auth_source: authInfo?.auth_source ?? "none",
			active_token_count: authInfo?.active_token_count ?? 0,
			agent_last_seen_at: agentLastSeen,
			agent_online: agentOnline,
			allow_remote_actions: toInt(m.allow_remote_actions) === 1,
		};
	});

	return {
		machines,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
		server_time: nowSecs,
	};
}

export async function queryOverview(env: Env, machine?: string) {
	const nowSecs = Math.floor(Date.now() / 1000);
	const defaultInterval = toInt(env.DEFAULT_SCAN_INTERVAL_SECS, 1800);
	const thresholds = await loadThresholds(env.DB, defaultInterval);

	const machinesRes = machine
		? await env.DB.prepare("SELECT * FROM machines WHERE machine_id = ?1")
				.bind(machine)
				.all<Record<string, unknown>>()
		: await env.DB.prepare("SELECT * FROM machines ORDER BY machine_id ASC").all<
				Record<string, unknown>
			>();

	const repoStats = await env.DB.prepare(
		`SELECT machine_id,
            COUNT(*) AS repos,
            SUM(CASE WHEN dirty_count > 0 THEN 1 ELSE 0 END) AS dirty,
            SUM(CASE WHEN ahead_count > 0 THEN 1 ELSE 0 END) AS unpushed,
            SUM(stash_count) AS stashes,
            SUM(worktree_count) AS worktrees,
            SUM(plan_file_count) AS plan_files,
            SUM(CASE WHEN has_error = 1 THEN 1 ELSE 0 END) AS errors
     FROM latest_repo_state
     GROUP BY machine_id`,
	).all<Record<string, unknown>>();

	const attStats = await env.DB.prepare(
		"SELECT machine_id, COUNT(*) AS attention_items FROM attention_items GROUP BY machine_id",
	).all<Record<string, unknown>>();

	const prCountRow = await env.DB.prepare("SELECT COUNT(*) AS open_prs FROM pull_requests").first<{
		open_prs: unknown;
	}>();

	const repoMap = new Map(repoStats.results.map((r) => [String(r.machine_id ?? ""), r]));
	const attMap = new Map(
		attStats.results.map((r) => [String(r.machine_id ?? ""), toInt(r.attention_items)]),
	);

	const perMachine = machinesRes.results.map((m) => {
		const id = String(m.machine_id ?? "");
		const rs = repoMap.get(id);
		const lastSeen = toInt(m.last_seen_at);
		const interval = Math.max(60, toInt(m.scan_interval_secs, defaultInterval));
		const ageSecs = Math.max(0, nowSecs - lastSeen);
		return {
			machine_id: id,
			display_name: String(m.display_name ?? id),
			last_seen_at: lastSeen,
			stale: ageSecs > interval * thresholds.stale_machine_intervals,
			repos: rs ? toInt(rs.repos) : 0,
			dirty: rs ? toInt(rs.dirty) : 0,
			unpushed: rs ? toInt(rs.unpushed) : 0,
			stashes: rs ? toInt(rs.stashes) : 0,
			worktrees: rs ? toInt(rs.worktrees) : 0,
			plan_files: rs ? toInt(rs.plan_files) : 0,
			errors: rs ? toInt(rs.errors) : 0,
			attention_items: attMap.get(id) ?? 0,
		};
	});

	return {
		machines: perMachine,
		open_prs: prCountRow ? toInt(prCountRow.open_prs) : 0,
		github_pr_attention_items: attMap.get("github") ?? 0,
		server_time: nowSecs,
	};
}

export async function queryAttention(
	env: Env,
	filters: { machine?: string; kind?: string; severity?: number; limit?: number; cursor?: string },
) {
	const limit = clampLimit(filters.limit, 25, 100);
	const offset = decodeOffsetCursor(filters.cursor);
	const where: string[] = [];
	const binds: unknown[] = [];

	if (filters.machine) {
		binds.push(filters.machine);
		where.push(`machine_id = ?${binds.length}`);
	}
	if (filters.kind) {
		binds.push(filters.kind);
		where.push(`kind = ?${binds.length}`);
	}
	if (filters.severity !== undefined) {
		binds.push(filters.severity);
		where.push(`severity >= CAST(?${binds.length} AS INTEGER)`);
	}

	const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
	const rows = await env.DB.prepare(
		`SELECT * FROM attention_items ${whereSql}
     ORDER BY severity DESC, age_secs DESC, item_key ASC
     LIMIT CAST(?${binds.length + 1} AS INTEGER) OFFSET CAST(?${binds.length + 2} AS INTEGER)`,
	)
		.bind(...binds, limit + 1, offset)
		.all<Record<string, unknown>>();

	const hasMore = rows.results.length > limit;
	return {
		items: rows.results.slice(0, limit).map((r) => ({
			item_key: String(r.item_key ?? ""),
			kind: String(r.kind ?? ""),
			machine_id: String(r.machine_id ?? ""),
			repo_key: String(r.repo_key ?? ""),
			ref_name: r.ref_name ? String(r.ref_name) : null,
			severity: toInt(r.severity),
			age_secs: toInt(r.age_secs),
			reason: String(r.reason ?? ""),
			computed_at: toInt(r.computed_at),
		})),
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
	};
}

export async function queryRepos(
	env: Env,
	filters: {
		machine?: string;
		dirty?: boolean;
		ahead?: boolean;
		behind?: boolean;
		limit?: number;
		cursor?: string;
	},
) {
	const limit = clampLimit(filters.limit, 25, 100);
	const offset = decodeOffsetCursor(filters.cursor);
	const where: string[] = [];
	const binds: unknown[] = [];

	if (filters.machine) {
		binds.push(filters.machine);
		where.push(`machine_id = ?${binds.length}`);
	}
	if (filters.dirty === true) where.push("dirty_count > 0");
	if (filters.ahead === true) where.push("ahead_count > 0");
	if (filters.behind === true) where.push("behind_count > 0");

	const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
	const rows = await env.DB.prepare(
		`SELECT machine_id, repo_key, name, path, received_at, scanned_at,
            dirty_count, ahead_count, behind_count, default_behind_origin,
            worktree_count, stash_count, plan_file_count, has_error, state_json
     FROM latest_repo_state ${whereSql}
     ORDER BY name COLLATE NOCASE ASC, machine_id ASC
     LIMIT CAST(?${binds.length + 1} AS INTEGER) OFFSET CAST(?${binds.length + 2} AS INTEGER)`,
	)
		.bind(...binds, limit + 1, offset)
		.all<Record<string, unknown>>();

	const hasMore = rows.results.length > limit;
	const repos = rows.results.slice(0, limit).map((r) => {
		const state = parseRepoStateJson(r.state_json);
		return {
			machine_id: String(r.machine_id ?? ""),
			repo_key: String(r.repo_key ?? ""),
			name: String(r.name ?? ""),
			path: String(r.path ?? ""),
			current_branch: state?.current_branch ?? null,
			default_branch: state?.default_branch ?? "main",
			detached: state?.detached ?? false,
			ahead: toInt(r.ahead_count),
			behind: toInt(r.behind_count),
			default_behind_origin: toNullableInt(r.default_behind_origin),
			dirty_count: toInt(r.dirty_count),
			worktree_count: toInt(r.worktree_count),
			stash_count: toInt(r.stash_count),
			plan_file_count: toInt(r.plan_file_count),
			has_error: toInt(r.has_error) === 1,
			received_at: toInt(r.received_at),
		};
	});

	return {
		repos,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
	};
}
