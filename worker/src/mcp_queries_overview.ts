import { loadThresholds } from "./attention";
import { loadActiveSnoozeMap } from "./attention_snooze";
import { listMachineAuthSummary } from "./auth";
import {
	clampLimit,
	decodeOffsetCursor,
	encodeOffsetCursor,
	parseRepoStateJson,
	toInt,
	toNullableInt,
} from "./db";
import { computeRepoConventionHealth } from "./health_score";
import { AGENT_ONLINE_WINDOW_SECS, parseAcceptJobsFrom } from "./jobs";
import { isPinnedRepoKey, loadPinnedSet } from "./pins";
import { getTargetConventionVersion } from "./prep_state";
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
			accept_jobs_from: parseAcceptJobsFrom(m.accept_jobs_from),
			role: m.role === "admin" ? "admin" : "member",
			revoked_at: toNullableInt(m.revoked_at),
			revoked_reason: typeof m.revoked_reason === "string" ? m.revoked_reason : null,
			last_auth_error: typeof m.last_auth_error === "string" ? m.last_auth_error : null,
		};
	});

	return {
		machines,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
		server_time: nowSecs,
	};
}

export async function queryOverview(env: Env, machine?: string, pinnedOnly?: boolean) {
	const nowSecs = Math.floor(Date.now() / 1000);
	const defaultInterval = toInt(env.DEFAULT_SCAN_INTERVAL_SECS, 1800);
	const thresholds = await loadThresholds(env.DB, defaultInterval);
	const pinnedSet = await loadPinnedSet(env.DB);
	const snoozeMap = await loadActiveSnoozeMap(env.DB, nowSecs);
	const filterPinned = pinnedOnly === true;

	const machinesRes = machine
		? await env.DB.prepare("SELECT * FROM machines WHERE machine_id = ?1")
				.bind(machine)
				.all<Record<string, unknown>>()
		: await env.DB.prepare("SELECT * FROM machines ORDER BY machine_id ASC").all<
				Record<string, unknown>
			>();

	const repoMap = new Map<string, Record<string, unknown>>();
	const attMap = new Map<string, number>();
	let openPrsCount = 0;

	if (filterPinned) {
		const repoRows = await env.DB.prepare(
			`SELECT machine_id, repo_key, dirty_count, ahead_count, stash_count, worktree_count, plan_file_count, has_error
       FROM latest_repo_state`,
		).all<Record<string, unknown>>();
		for (const r of repoRows.results) {
			if (!isPinnedRepoKey(pinnedSet, String(r.repo_key ?? ""))) continue;
			const id = String(r.machine_id ?? "");
			const cur = repoMap.get(id) ?? {
				repos: 0,
				dirty: 0,
				unpushed: 0,
				stashes: 0,
				worktrees: 0,
				plan_files: 0,
				errors: 0,
			};
			cur.repos = toInt(cur.repos) + 1;
			if (toInt(r.dirty_count) > 0) cur.dirty = toInt(cur.dirty) + 1;
			if (toInt(r.ahead_count) > 0) cur.unpushed = toInt(cur.unpushed) + 1;
			cur.stashes = toInt(cur.stashes) + toInt(r.stash_count);
			cur.worktrees = toInt(cur.worktrees) + toInt(r.worktree_count);
			cur.plan_files = toInt(cur.plan_files) + toInt(r.plan_file_count);
			if (toInt(r.has_error) === 1) cur.errors = toInt(cur.errors) + 1;
			repoMap.set(id, cur);
		}
		const attRows = await env.DB.prepare(
			"SELECT item_key, machine_id, repo_key FROM attention_items WHERE resolved_at IS NULL",
		).all<Record<string, unknown>>();
		for (const a of attRows.results) {
			if (snoozeMap.has(String(a.item_key ?? ""))) continue;
			if (!isPinnedRepoKey(pinnedSet, String(a.repo_key ?? ""))) continue;
			const id = String(a.machine_id ?? "");
			attMap.set(id, (attMap.get(id) ?? 0) + 1);
		}
		const prRows = await env.DB.prepare("SELECT repo_key FROM pull_requests").all<{
			repo_key: string;
		}>();
		for (const pr of prRows.results) {
			if (isPinnedRepoKey(pinnedSet, pr.repo_key)) openPrsCount += 1;
		}
	} else {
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
		for (const r of repoStats.results) {
			repoMap.set(String(r.machine_id ?? ""), r);
		}
		const attRows = await env.DB.prepare(
			"SELECT item_key, machine_id FROM attention_items WHERE resolved_at IS NULL",
		).all<Record<string, unknown>>();
		for (const r of attRows.results) {
			if (snoozeMap.has(String(r.item_key ?? ""))) continue;
			const id = String(r.machine_id ?? "");
			attMap.set(id, (attMap.get(id) ?? 0) + 1);
		}
		const prCountRow = await env.DB.prepare(
			"SELECT COUNT(*) AS open_prs FROM pull_requests",
		).first<{ open_prs: unknown }>();
		openPrsCount = prCountRow ? toInt(prCountRow.open_prs) : 0;
	}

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
		open_prs: openPrsCount,
		github_pr_attention_items: attMap.get("github") ?? 0,
		pinned_only: filterPinned,
		pinned_repo_count: pinnedSet.size,
		server_time: nowSecs,
	};
}

export async function queryAttention(
	env: Env,
	filters: {
		machine?: string;
		kind?: string;
		severity?: number;
		pinned_only?: boolean;
		include_snoozed?: boolean;
		limit?: number;
		cursor?: string;
	},
) {
	const limit = clampLimit(filters.limit, 25, 100);
	const offset = decodeOffsetCursor(filters.cursor);
	const pinnedSet = await loadPinnedSet(env.DB);
	const snoozeMap = await loadActiveSnoozeMap(env.DB);
	const includeSnoozed = filters.include_snoozed === true;
	const where: string[] = ["resolved_at IS NULL"];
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

	const whereSql = `WHERE ${where.join(" AND ")}`;
	const rows = await env.DB.prepare(
		`SELECT * FROM attention_items ${whereSql}
     ORDER BY severity DESC, age_secs DESC, item_key ASC`,
	)
		.bind(...binds)
		.all<Record<string, unknown>>();

	let snoozedCount = 0;
	const mapped = rows.results
		.map((r) => {
			const itemKey = String(r.item_key ?? "");
			const repoKey = String(r.repo_key ?? "");
			const computedAt = toInt(r.computed_at);
			const snooze = snoozeMap.get(itemKey);
			return {
				item_key: itemKey,
				kind: String(r.kind ?? ""),
				machine_id: String(r.machine_id ?? ""),
				repo_key: repoKey,
				ref_name: r.ref_name ? String(r.ref_name) : null,
				severity: toInt(r.severity),
				age_secs: toInt(r.age_secs),
				reason: String(r.reason ?? ""),
				computed_at: computedAt,
				first_seen_at: toInt(r.first_seen_at, computedAt),
				pinned: isPinnedRepoKey(pinnedSet, repoKey),
				snoozed_until: snooze ? snooze.snoozed_until : null,
				snooze_reason: snooze ? snooze.reason : null,
			};
		})
		.filter((item) => {
			if (filters.pinned_only === true && !item.pinned) return false;
			if (item.snoozed_until !== null) {
				snoozedCount += 1;
				return includeSnoozed;
			}
			return true;
		});

	const slice = mapped.slice(offset, offset + limit);
	const hasMore = offset + limit < mapped.length;
	return {
		items: slice,
		snoozed_count: snoozedCount,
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
		pinned_only?: boolean;
		limit?: number;
		cursor?: string;
	},
) {
	const limit = clampLimit(filters.limit, 25, 100);
	const offset = decodeOffsetCursor(filters.cursor);
	const pinnedSet = await loadPinnedSet(env.DB);
	const nowSecs = Math.floor(Date.now() / 1000);
	const targetVersion = getTargetConventionVersion(env);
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
     ORDER BY name COLLATE NOCASE ASC, machine_id ASC`,
	)
		.bind(...binds)
		.all<Record<string, unknown>>();

	const mapped = rows.results
		.map((r) => {
			const state = parseRepoStateJson(r.state_json);
			const repoKey = String(r.repo_key ?? "");
			const health = state
				? computeRepoConventionHealth(state, repoKey, nowSecs, targetVersion)
				: null;
			return {
				machine_id: String(r.machine_id ?? ""),
				repo_key: repoKey,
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
				pinned: isPinnedRepoKey(pinnedSet, repoKey),
				convention_health_score: health?.score ?? null,
			};
		})
		.filter((repo) => (filters.pinned_only === true ? repo.pinned : true));

	const ordered = [...mapped.filter((r) => r.pinned), ...mapped.filter((r) => !r.pinned)];
	const slice = ordered.slice(offset, offset + limit);
	const hasMore = offset + limit < ordered.length;

	return {
		repos: slice,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
	};
}
