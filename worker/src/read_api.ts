import type { Context } from "hono";
import { loadThresholds } from "./attention";
import { queryAttentionChanges } from "./attention_changes";
import { loadActiveSnoozeMap } from "./attention_snooze";
import { authenticateRead, listMachineAuthSummary } from "./auth";
import {
	clampLimit,
	decodeOffsetCursor,
	encodeOffsetCursor,
	parseRepoStateJson,
	toInt,
	toNullableInt,
} from "./db";
import { AGENT_ONLINE_WINDOW_SECS, parseAcceptJobsFrom } from "./jobs";
import { isPinnedRepoKey, loadPinnedSet } from "./pins";
import type { Env } from "./types";

interface MachineRow {
	machine_id: string;
	display_name: string;
	os: string;
	git_version: string | null;
	app_version: string;
	last_seen_at: unknown;
	last_snapshot_id: string | null;
	scan_interval_secs: unknown;
	agent_last_seen_at?: unknown;
	allow_remote_actions?: unknown;
	accept_jobs_from?: unknown;
	role?: unknown;
	revoked_at?: unknown;
	revoked_reason?: unknown;
	last_auth_error?: unknown;
}

interface LatestRepoRow {
	machine_id: string;
	repo_key: string;
	snapshot_id: string;
	name: string;
	path: string;
	received_at: unknown;
	scanned_at: unknown;
	dirty_count: unknown;
	ahead_count: unknown;
	behind_count: unknown;
	default_behind_origin: unknown;
	worktree_count: unknown;
	stash_count: unknown;
	plan_file_count: unknown;
	has_error: unknown;
	state_json: string;
}

export async function handleListMachines(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}

	const nowSecs = Math.floor(Date.now() / 1000);
	const defaultInterval = toInt(c.env.DEFAULT_SCAN_INTERVAL_SECS, 1800);

	try {
		const thresholds = await loadThresholds(c.env.DB, defaultInterval);
		const authSummaryMap = await listMachineAuthSummary(c.env);
		const machines = await c.env.DB.prepare(
			"SELECT * FROM machines ORDER BY machine_id ASC",
		).all<MachineRow>();

		const counts = await c.env.DB.prepare(
			`SELECT machine_id,
              COUNT(*) AS repo_count,
              SUM(CASE WHEN has_error = 1 THEN 1 ELSE 0 END) AS error_count,
              SUM(CASE WHEN dirty_count > 0 THEN 1 ELSE 0 END) AS dirty_count
       FROM latest_repo_state
       GROUP BY machine_id`,
		).all<{
			machine_id: string;
			repo_count: unknown;
			error_count: unknown;
			dirty_count: unknown;
		}>();

		const countMap = new Map(
			counts.results.map((r) => [
				r.machine_id,
				{
					repo_count: toInt(r.repo_count),
					error_count: toInt(r.error_count),
					dirty_count: toInt(r.dirty_count),
				},
			]),
		);

		const items = machines.results.map((m) => {
			const lastSeen = toInt(m.last_seen_at);
			const interval = Math.max(60, toInt(m.scan_interval_secs, defaultInterval));
			const ageSecs = Math.max(0, nowSecs - lastSeen);
			const stale = ageSecs > interval * thresholds.stale_machine_intervals;
			const stats = countMap.get(m.machine_id) ?? {
				repo_count: 0,
				error_count: 0,
				dirty_count: 0,
			};
			const authInfo = authSummaryMap.get(m.machine_id);
			const agentLastSeen = toNullableInt(m.agent_last_seen_at);
			const agentOnline =
				agentLastSeen !== null && Math.max(0, nowSecs - agentLastSeen) <= AGENT_ONLINE_WINDOW_SECS;
			return {
				machine_id: m.machine_id,
				display_name: m.display_name,
				os: m.os,
				git_version: m.git_version,
				app_version: m.app_version,
				last_seen_at: lastSeen,
				last_snapshot_id: m.last_snapshot_id,
				scan_interval_secs: interval,
				age_secs: ageSecs,
				stale,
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
				...stats,
			};
		});

		return c.json({ machines: items, server_time: nowSecs });
	} catch (err) {
		console.error("list_machines_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}

export async function handleListRepos(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}

	const machine = c.req.query("machine")?.trim() || null;
	const dirtyOnly = c.req.query("dirty") === "true" || c.req.query("dirty") === "1";
	const aheadOnly = c.req.query("ahead") === "true" || c.req.query("ahead") === "1";
	const behindOnly = c.req.query("behind") === "true" || c.req.query("behind") === "1";
	const pinnedOnly = c.req.query("pinned_only") === "true" || c.req.query("pinned_only") === "1";
	const limit = clampLimit(c.req.query("limit"), 50, 200);
	const offset = decodeOffsetCursor(c.req.query("cursor"));

	const where: string[] = [];
	const binds: unknown[] = [];
	if (machine) {
		binds.push(machine);
		where.push(`machine_id = ?${binds.length}`);
	}
	if (dirtyOnly) where.push("dirty_count > 0");
	if (aheadOnly) where.push("ahead_count > 0");
	if (behindOnly) where.push("behind_count > 0");

	const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

	try {
		const pinnedSet = await loadPinnedSet(c.env.DB);
		const rows = await c.env.DB.prepare(
			`SELECT * FROM latest_repo_state ${whereSql}
       ORDER BY name COLLATE NOCASE ASC, machine_id ASC`,
		)
			.bind(...binds)
			.all<LatestRepoRow>();

		const filtered = pinnedOnly
			? rows.results.filter((row) => isPinnedRepoKey(pinnedSet, row.repo_key))
			: rows.results;
		const ordered = [
			...filtered.filter((row) => isPinnedRepoKey(pinnedSet, row.repo_key)),
			...filtered.filter((row) => !isPinnedRepoKey(pinnedSet, row.repo_key)),
		];
		const hasMore = ordered.length > offset + limit;
		const pageRows = ordered.slice(offset, offset + limit);
		const repos = pageRows.map((row) => ({
			machine_id: row.machine_id,
			repo_key: row.repo_key,
			snapshot_id: row.snapshot_id,
			received_at: toInt(row.received_at),
			scanned_at: toInt(row.scanned_at),
			dirty_count: toInt(row.dirty_count),
			ahead_count: toInt(row.ahead_count),
			behind_count: toInt(row.behind_count),
			default_behind_origin: toNullableInt(row.default_behind_origin),
			worktree_count: toInt(row.worktree_count),
			stash_count: toInt(row.stash_count),
			plan_file_count: toInt(row.plan_file_count),
			has_error: toInt(row.has_error) === 1,
			pinned: isPinnedRepoKey(pinnedSet, row.repo_key),
			state: parseRepoStateJson(row.state_json),
		}));

		return c.json({
			repos,
			next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
		});
	} catch (err) {
		console.error("list_repos_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}

export async function handleGetRepo(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}

	const rawParam = c.req.param("repo_key") ?? c.req.query("repo_key") ?? "";
	const wildcard = c.req.path.startsWith("/v1/repos/")
		? c.req.path.slice("/v1/repos/".length)
		: rawParam;
	let repoKey = rawParam;
	try {
		repoKey = decodeURIComponent(wildcard || rawParam);
	} catch {
		repoKey = wildcard || rawParam;
	}
	if (!repoKey) {
		return c.json({ error: "Missing repo_key" }, 400);
	}

	const machine = c.req.query("machine")?.trim() || null;

	try {
		const sql = machine
			? "SELECT * FROM latest_repo_state WHERE repo_key = ?1 AND machine_id = ?2"
			: "SELECT * FROM latest_repo_state WHERE repo_key = ?1 ORDER BY machine_id ASC";
		const stmt = machine
			? c.env.DB.prepare(sql).bind(repoKey, machine)
			: c.env.DB.prepare(sql).bind(repoKey);
		const rows = await stmt.all<LatestRepoRow>();
		if (rows.results.length === 0) {
			return c.json({ error: "Repository not found" }, 404);
		}

		const prs = await c.env.DB.prepare(
			"SELECT * FROM pull_requests WHERE repo_key = ?1 ORDER BY updated_at DESC",
		)
			.bind(repoKey)
			.all<Record<string, unknown>>();

		return c.json({
			repo_key: repoKey,
			machines: rows.results.map((r) => ({
				machine_id: r.machine_id,
				snapshot_id: r.snapshot_id,
				received_at: toInt(r.received_at),
				scanned_at: toInt(r.scanned_at),
				state: parseRepoStateJson(r.state_json),
			})),
			pull_requests: prs.results.map((pr) => ({
				repo_key: String(pr.repo_key ?? ""),
				pr_number: toInt(pr.pr_number),
				title: String(pr.title ?? ""),
				author: String(pr.author ?? ""),
				draft: toInt(pr.draft) === 1,
				review_state: String(pr.review_state ?? "pending"),
				checks_state: String(pr.checks_state ?? "unknown"),
				created_at: toInt(pr.created_at),
				updated_at: toInt(pr.updated_at),
				url: String(pr.url ?? ""),
			})),
		});
	} catch (err) {
		console.error("get_repo_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}

export async function handleListAttention(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}

	const machine = c.req.query("machine")?.trim() || null;
	const kind = c.req.query("kind")?.trim() || null;
	const minSeverity = toNullableInt(c.req.query("severity"));
	const pinnedOnly = c.req.query("pinned_only") === "true" || c.req.query("pinned_only") === "1";
	const includeSnoozed =
		c.req.query("include_snoozed") === "true" || c.req.query("include_snoozed") === "1";
	const limit = clampLimit(c.req.query("limit"), 50, 200);
	const offset = decodeOffsetCursor(c.req.query("cursor"));

	const where: string[] = ["resolved_at IS NULL"];
	const binds: unknown[] = [];
	if (machine) {
		binds.push(machine);
		where.push(`machine_id = ?${binds.length}`);
	}
	if (kind) {
		binds.push(kind);
		where.push(`kind = ?${binds.length}`);
	}
	if (minSeverity !== null) {
		binds.push(minSeverity);
		where.push(`severity >= CAST(?${binds.length} AS INTEGER)`);
	}

	const whereSql = `WHERE ${where.join(" AND ")}`;

	try {
		const pinnedSet = await loadPinnedSet(c.env.DB);
		const snoozeMap = await loadActiveSnoozeMap(c.env.DB);
		const rows = await c.env.DB.prepare(
			`SELECT * FROM attention_items ${whereSql}
       ORDER BY severity DESC, age_secs DESC, item_key ASC`,
		)
			.bind(...binds)
			.all<{
				item_key: string;
				kind: string;
				machine_id: string;
				repo_key: string;
				ref_name: string | null;
				severity: unknown;
				age_secs: unknown;
				reason: string;
				computed_at: unknown;
				first_seen_at?: unknown;
			}>();

		let snoozedCount = 0;
		const filtered = rows.results.filter((r) => {
			if (pinnedOnly && !isPinnedRepoKey(pinnedSet, r.repo_key)) return false;
			if (snoozeMap.has(r.item_key)) {
				snoozedCount += 1;
				return includeSnoozed;
			}
			return true;
		});
		const hasMore = filtered.length > offset + limit;
		return c.json({
			items: filtered.slice(offset, offset + limit).map((r) => {
				const computedAt = toInt(r.computed_at);
				const snooze = snoozeMap.get(r.item_key);
				return {
					item_key: r.item_key,
					kind: r.kind,
					machine_id: r.machine_id,
					repo_key: r.repo_key,
					ref_name: r.ref_name,
					severity: toInt(r.severity),
					age_secs: toInt(r.age_secs),
					reason: r.reason,
					computed_at: computedAt,
					first_seen_at: toInt(r.first_seen_at, computedAt),
					snoozed_until: snooze ? snooze.snoozed_until : null,
					snooze_reason: snooze ? snooze.reason : null,
				};
			}),
			snoozed_count: snoozedCount,
			next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
		});
	} catch (err) {
		console.error("list_attention_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}

export async function handleGetAttentionChanges(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const sinceRaw = c.req.query("since")?.trim();
	const since = sinceRaw ? Number(sinceRaw) : 0;
	if (!Number.isFinite(since) || since < 0) {
		return c.json({ error: "since must be a non-negative unix timestamp in seconds" }, 400);
	}
	const machine = c.req.query("machine")?.trim() || undefined;
	const pinnedOnly = c.req.query("pinned_only") === "true" || c.req.query("pinned_only") === "1";
	const limit = clampLimit(c.req.query("limit"), 50, 200);
	try {
		return c.json(
			await queryAttentionChanges(c.env, { since, machine, pinned_only: pinnedOnly, limit }),
		);
	} catch (err) {
		console.error("attention_changes_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}

export async function handleGetHistory(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}

	const repoKey = c.req.query("repo_key")?.trim() || "";
	if (!repoKey) {
		return c.json({ error: "Missing repo_key query parameter" }, 400);
	}
	const machine = c.req.query("machine")?.trim() || null;
	const limit = clampLimit(c.req.query("limit"), 30, 100);
	const offset = decodeOffsetCursor(c.req.query("cursor"));

	try {
		const sql = machine
			? `SELECT snapshot_id, machine_id, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error
         FROM repo_snapshots WHERE repo_key = ?1 AND machine_id = ?2
         ORDER BY received_at DESC LIMIT CAST(?3 AS INTEGER) OFFSET CAST(?4 AS INTEGER)`
			: `SELECT snapshot_id, machine_id, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error
         FROM repo_snapshots WHERE repo_key = ?1
         ORDER BY received_at DESC LIMIT CAST(?2 AS INTEGER) OFFSET CAST(?3 AS INTEGER)`;

		const stmt = machine
			? c.env.DB.prepare(sql).bind(repoKey, machine, limit + 1, offset)
			: c.env.DB.prepare(sql).bind(repoKey, limit + 1, offset);
		const rows = await stmt.all<Record<string, unknown>>();
		const hasMore = rows.results.length > limit;

		return c.json({
			repo_key: repoKey,
			points: rows.results.slice(0, limit).map((r) => ({
				snapshot_id: String(r.snapshot_id ?? ""),
				machine_id: String(r.machine_id ?? ""),
				received_at: toInt(r.received_at),
				scanned_at: toInt(r.scanned_at),
				dirty_count: toInt(r.dirty_count),
				ahead_count: toInt(r.ahead_count),
				behind_count: toInt(r.behind_count),
				default_behind_origin: toNullableInt(r.default_behind_origin),
				worktree_count: toInt(r.worktree_count),
				stash_count: toInt(r.stash_count),
				plan_file_count: toInt(r.plan_file_count),
				has_error: toInt(r.has_error) === 1,
			})),
			next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
		});
	} catch (err) {
		console.error("get_history_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}
