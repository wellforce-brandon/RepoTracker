import { loadThresholds } from "./attention";
import {
	clampLimit,
	decodeOffsetCursor,
	encodeOffsetCursor,
	parseRepoStateJson,
	toInt,
	toNullableInt,
} from "./db";
import { ToolRefusalError } from "./mcp_queries_overview";
import { isPinnedRepoKey, loadPinnedSet } from "./pins";
import type { Env, RepoState } from "./types";

const MAX_INLINE_ITEMS = 25;
const DAY_SECS = 86400;

function detectWorktreeAgentKind(branch: string | null, wtPath: string): string | null {
	if (branch) {
		const lower = branch.trim().toLowerCase();
		if (lower.startsWith("claude/") || lower.startsWith("claude-")) return "claude";
		if (lower.startsWith("codex/") || lower.startsWith("codex-")) return "codex";
		if (lower.startsWith("agent/") || lower.startsWith("agent-")) return "agent";
	}
	const norm = wtPath.replace(/\\/g, "/").toLowerCase();
	if (norm.includes("/.claude/worktrees/") || norm.includes("/claude-")) return "claude";
	if (norm.includes("/.codex/") || norm.includes("/codex-")) return "codex";
	if (norm.includes("/agent-")) return "agent";
	return null;
}

function classifyWorktreeBucket(wt: {
	is_main: boolean;
	locked: boolean;
	prunable: boolean;
	staged: number;
	unstaged: number;
	untracked: number;
	conflicted: number;
	status_skipped: boolean;
	merged_into_default: boolean | null;
	ahead_of_default?: number | null;
}): "main" | "dirty" | "safe_to_remove" | "unique_commits" | "other" {
	if (wt.is_main) return "main";
	if (wt.staged + wt.unstaged + wt.untracked + wt.conflicted > 0) return "dirty";
	if (wt.prunable || (wt.merged_into_default === true && !wt.locked && !wt.status_skipped)) {
		return "safe_to_remove";
	}
	if ((wt.ahead_of_default ?? 0) > 0 || wt.merged_into_default === false) return "unique_commits";
	return "other";
}

export async function queryRepoDetail(env: Env, repoKey: string, machine?: string) {
	const rows = machine
		? await env.DB.prepare(
				"SELECT * FROM latest_repo_state WHERE repo_key = ?1 AND machine_id = ?2",
			)
				.bind(repoKey, machine)
				.all<Record<string, unknown>>()
		: await env.DB.prepare(
				"SELECT * FROM latest_repo_state WHERE repo_key = ?1 ORDER BY machine_id ASC",
			)
				.bind(repoKey)
				.all<Record<string, unknown>>();

	if (rows.results.length === 0) {
		throw new ToolRefusalError("not_found", `Repository '${repoKey}' was not found.`);
	}

	const prs = await env.DB.prepare(
		"SELECT * FROM pull_requests WHERE repo_key = ?1 ORDER BY updated_at DESC LIMIT 25",
	)
		.bind(repoKey)
		.all<Record<string, unknown>>();

	const pinnedSet = await loadPinnedSet(env.DB);
	return {
		repo_key: repoKey,
		pinned: isPinnedRepoKey(pinnedSet, repoKey),
		machines: rows.results.map((r) => {
			const state = parseRepoStateJson(r.state_json);
			if (!state) {
				return {
					machine_id: String(r.machine_id ?? ""),
					received_at: toInt(r.received_at),
					state: null,
				};
			}
			const truncatedSections: string[] = [];
			if (state.worktrees.length > MAX_INLINE_ITEMS) truncatedSections.push("worktrees");
			if (state.stashes.length > MAX_INLINE_ITEMS) truncatedSections.push("stashes");
			if (state.branches.length > MAX_INLINE_ITEMS) truncatedSections.push("branches");

			return {
				machine_id: String(r.machine_id ?? ""),
				received_at: toInt(r.received_at),
				scanned_at: toInt(r.scanned_at),
				worktree_count: state.worktrees.length,
				stash_count: state.stashes.length,
				branch_count: state.branches.length,
				truncated_sections: truncatedSections,
				state: {
					...state,
					worktrees: state.worktrees.slice(0, MAX_INLINE_ITEMS),
					stashes: state.stashes.slice(0, MAX_INLINE_ITEMS),
					branches: state.branches.slice(0, MAX_INLINE_ITEMS),
				},
			};
		}),
		pull_requests: prs.results.map((pr) => ({
			pr_number: toInt(pr.pr_number),
			title: String(pr.title ?? ""),
			author: String(pr.author ?? ""),
			draft: toInt(pr.draft) === 1,
			review_state: String(pr.review_state ?? "pending"),
			checks_state: String(pr.checks_state ?? "unknown"),
			updated_at: toInt(pr.updated_at),
			url: String(pr.url ?? ""),
		})),
	};
}

export async function queryWorktrees(
	env: Env,
	filters: {
		machine?: string;
		repo_key?: string;
		idle?: boolean;
		prunable?: boolean;
		merged?: boolean;
		bucket?: string;
		agent_only?: boolean;
		pinned_only?: boolean;
		limit?: number;
		cursor?: string;
	},
) {
	const limit = clampLimit(filters.limit, 25, 100);
	const offset = decodeOffsetCursor(filters.cursor);
	const nowSecs = Math.floor(Date.now() / 1000);
	const thresholds = await loadThresholds(env.DB);
	const pinnedSet = await loadPinnedSet(env.DB);
	const idleCutoff = thresholds.idle_worktree_days * DAY_SECS;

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
		`SELECT machine_id, repo_key, state_json FROM latest_repo_state ${whereSql}
     ORDER BY repo_key ASC, machine_id ASC`,
	)
		.bind(...binds)
		.all<{ machine_id: string; repo_key: string; state_json: string }>();

	const matched: Array<Record<string, unknown>> = [];
	const summary = { main: 0, safe_to_remove: 0, unique_commits: 0, dirty: 0, other: 0 };
	for (const row of rows.results) {
		if (filters.pinned_only === true && !isPinnedRepoKey(pinnedSet, row.repo_key)) continue;
		const state = parseRepoStateJson(row.state_json);
		if (!state) continue;
		for (const wt of state.worktrees) {
			const ageSecs = wt.last_commit_at ? Math.max(0, nowSecs - wt.last_commit_at) : 0;
			const isIdle =
				!wt.is_main &&
				(wt.prunable ||
					wt.merged_into_default === true ||
					(wt.last_commit_at !== null && ageSecs >= idleCutoff));
			const bucket = classifyWorktreeBucket(wt);
			const agentKind =
				wt.agent_kind ?? (wt.is_main ? null : detectWorktreeAgentKind(wt.branch, wt.path));
			if (filters.idle === true && !isIdle) continue;
			if (filters.prunable === true && !wt.prunable) continue;
			if (filters.merged === true && wt.merged_into_default !== true) continue;
			if (filters.bucket && bucket !== filters.bucket) continue;
			if (filters.agent_only === true && !agentKind) continue;

			summary[bucket] += 1;
			matched.push({
				machine_id: row.machine_id,
				repo_key: row.repo_key,
				path: wt.path,
				branch: wt.branch,
				is_main: wt.is_main,
				locked: wt.locked,
				prunable: wt.prunable,
				merged_into_default: wt.merged_into_default,
				ahead_of_default: wt.ahead_of_default ?? null,
				agent_kind: agentKind,
				bucket,
				dirty: wt.staged + wt.unstaged + wt.untracked + wt.conflicted,
				status_skipped: wt.status_skipped,
				last_commit_at: wt.last_commit_at,
				age_days: wt.last_commit_at ? Math.floor(ageSecs / DAY_SECS) : null,
			});
		}
	}

	const slice = matched.slice(offset, offset + limit);
	const hasMore = offset + limit < matched.length;
	return {
		worktrees: slice,
		summary,
		total: matched.length,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
	};
}

export async function queryStashes(
	env: Env,
	filters: {
		machine?: string;
		repo_key?: string;
		pinned_only?: boolean;
		limit?: number;
		cursor?: string;
	},
) {
	const limit = clampLimit(filters.limit, 25, 100);
	const offset = decodeOffsetCursor(filters.cursor);
	const nowSecs = Math.floor(Date.now() / 1000);
	const pinnedSet = await loadPinnedSet(env.DB);

	const where: string[] = ["stash_count > 0"];
	const binds: unknown[] = [];
	if (filters.machine) {
		binds.push(filters.machine);
		where.push(`machine_id = ?${binds.length}`);
	}
	if (filters.repo_key) {
		binds.push(filters.repo_key);
		where.push(`repo_key = ?${binds.length}`);
	}

	const rows = await env.DB.prepare(
		`SELECT machine_id, repo_key, state_json FROM latest_repo_state
     WHERE ${where.join(" AND ")}
     ORDER BY repo_key ASC, machine_id ASC`,
	)
		.bind(...binds)
		.all<{ machine_id: string; repo_key: string; state_json: string }>();

	const matched: Array<Record<string, unknown>> = [];
	for (const row of rows.results) {
		if (filters.pinned_only === true && !isPinnedRepoKey(pinnedSet, row.repo_key)) continue;
		const state = parseRepoStateJson(row.state_json);
		if (!state) continue;
		for (const stash of state.stashes) {
			const ageSecs = stash.created_at > 0 ? Math.max(0, nowSecs - stash.created_at) : 0;
			matched.push({
				machine_id: row.machine_id,
				repo_key: row.repo_key,
				index: stash.index,
				ref_name: stash.ref_name,
				branch: stash.branch,
				subject: stash.subject,
				sha: stash.sha ?? null,
				files_changed: stash.files_changed ?? null,
				insertions: stash.insertions ?? null,
				deletions: stash.deletions ?? null,
				files: stash.files ?? [],
				created_at: stash.created_at,
				age_secs: ageSecs,
				age_days: Math.floor(ageSecs / DAY_SECS),
			});
		}
	}

	const slice = matched.slice(offset, offset + limit);
	const hasMore = offset + limit < matched.length;
	return {
		stashes: slice,
		total: matched.length,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
	};
}

export async function queryCompareMachines(
	env: Env,
	filters: {
		repo_key?: string;
		only_diff?: boolean;
		pinned_only?: boolean;
		limit?: number;
		cursor?: string;
	},
) {
	const limit = clampLimit(filters.limit, 25, 100);
	const offset = decodeOffsetCursor(filters.cursor);
	const pinnedSet = await loadPinnedSet(env.DB);

	const machineRows = await env.DB.prepare(
		"SELECT machine_id FROM machines ORDER BY machine_id ASC",
	).all<{ machine_id: string }>();
	const allMachines = machineRows.results.map((m) => m.machine_id);

	const rows = filters.repo_key
		? await env.DB.prepare(
				"SELECT machine_id, repo_key, name, state_json FROM latest_repo_state WHERE repo_key = ?1 ORDER BY machine_id ASC",
			)
				.bind(filters.repo_key)
				.all<{ machine_id: string; repo_key: string; name: string; state_json: string }>()
		: await env.DB.prepare(
				"SELECT machine_id, repo_key, name, state_json FROM latest_repo_state ORDER BY repo_key ASC, machine_id ASC",
			).all<{ machine_id: string; repo_key: string; name: string; state_json: string }>();

	const grouped = new Map<
		string,
		Array<{ machine_id: string; name: string; state: RepoState | null }>
	>();
	for (const row of rows.results) {
		const list = grouped.get(row.repo_key) ?? [];
		list.push({
			machine_id: row.machine_id,
			name: row.name,
			state: parseRepoStateJson(row.state_json),
		});
		grouped.set(row.repo_key, list);
	}

	const comparisons: Array<Record<string, unknown>> = [];
	for (const [repoKey, entries] of grouped.entries()) {
		const machineSummaries = entries.map((e) => {
			const s = e.state;
			const dirty = s
				? s.working_tree.staged +
					s.working_tree.unstaged +
					s.working_tree.untracked +
					s.working_tree.conflicted
				: 0;
			return {
				machine_id: e.machine_id,
				branch: s?.detached ? "(detached)" : (s?.current_branch ?? null),
				ahead: s?.ahead ?? 0,
				behind: s?.behind ?? 0,
				dirty,
				stashes: s?.stashes.length ?? 0,
				worktrees: s?.worktrees.length ?? 0,
				plan_files: s?.working_tree.plan_files.length ?? 0,
				last_commit_sha: s?.last_commit?.sha ?? null,
			};
		});

		const branches = new Set(machineSummaries.map((m) => m.branch));
		const shas = new Set(machineSummaries.map((m) => m.last_commit_sha));
		const hasActivity = machineSummaries.some((m) => m.ahead > 0 || m.dirty > 0 || m.stashes > 0);
		const missingMachine = allMachines.length > 1 && machineSummaries.length < allMachines.length;
		const differs = branches.size > 1 || shas.size > 1 || hasActivity || missingMachine;

		if (filters.only_diff === true && !differs) continue;
		const pinned = isPinnedRepoKey(pinnedSet, repoKey);
		if (filters.pinned_only === true && !pinned) continue;

		comparisons.push({
			repo_key: repoKey,
			name: entries[0]?.name ?? repoKey,
			pinned,
			differs,
			missing_on_machines: allMachines.filter(
				(m) => !machineSummaries.some((ms) => ms.machine_id === m),
			),
			machines: machineSummaries,
		});
	}

	const orderedComparisons = [
		...comparisons.filter((c) => c.pinned === true),
		...comparisons.filter((c) => c.pinned !== true),
	];
	const slice = orderedComparisons.slice(offset, offset + limit);
	const hasMore = offset + limit < orderedComparisons.length;
	return {
		comparisons: slice,
		total: orderedComparisons.length,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
	};
}

export async function queryPullRequests(
	env: Env,
	filters: {
		repo_key?: string;
		failing_only?: boolean;
		pinned_only?: boolean;
		limit?: number;
		cursor?: string;
	},
) {
	const limit = clampLimit(filters.limit, 25, 100);
	const offset = decodeOffsetCursor(filters.cursor);
	const nowSecs = Math.floor(Date.now() / 1000);
	const pinnedSet = await loadPinnedSet(env.DB);

	const where: string[] = [];
	const binds: unknown[] = [];
	if (filters.repo_key) {
		binds.push(filters.repo_key);
		where.push(`repo_key = ?${binds.length}`);
	}
	if (filters.failing_only === true) {
		where.push("checks_state IN ('failure', 'error')");
	}
	const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

	const rows = await env.DB.prepare(
		`SELECT * FROM pull_requests ${whereSql}
     ORDER BY updated_at ASC`,
	)
		.bind(...binds)
		.all<Record<string, unknown>>();

	const mapped = rows.results
		.map((pr) => {
			const updatedAt = toInt(pr.updated_at);
			const repoKey = String(pr.repo_key ?? "");
			return {
				repo_key: repoKey,
				pr_number: toInt(pr.pr_number),
				title: String(pr.title ?? ""),
				author: String(pr.author ?? ""),
				draft: toInt(pr.draft) === 1,
				review_state: String(pr.review_state ?? "pending"),
				checks_state: String(pr.checks_state ?? "unknown"),
				created_at: toInt(pr.created_at),
				updated_at: updatedAt,
				age_secs: Math.max(0, nowSecs - updatedAt),
				url: String(pr.url ?? ""),
				pinned: isPinnedRepoKey(pinnedSet, repoKey),
			};
		})
		.filter((pr) => (filters.pinned_only === true ? pr.pinned : true));

	const slice = mapped.slice(offset, offset + limit);
	const hasMore = offset + limit < mapped.length;
	return {
		pull_requests: slice,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
	};
}

export async function queryHistory(
	env: Env,
	filters: { repo_key: string; machine?: string; limit?: number; cursor?: string },
) {
	const limit = clampLimit(filters.limit, 25, 100);
	const offset = decodeOffsetCursor(filters.cursor);
	const sql = filters.machine
		? `SELECT snapshot_id, machine_id, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error
       FROM repo_snapshots WHERE repo_key = ?1 AND machine_id = ?2
       ORDER BY received_at DESC LIMIT CAST(?3 AS INTEGER) OFFSET CAST(?4 AS INTEGER)`
		: `SELECT snapshot_id, machine_id, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error
       FROM repo_snapshots WHERE repo_key = ?1
       ORDER BY received_at DESC LIMIT CAST(?2 AS INTEGER) OFFSET CAST(?3 AS INTEGER)`;

	const stmt = filters.machine
		? env.DB.prepare(sql).bind(filters.repo_key, filters.machine, limit + 1, offset)
		: env.DB.prepare(sql).bind(filters.repo_key, limit + 1, offset);
	const rows = await stmt.all<Record<string, unknown>>();
	const hasMore = rows.results.length > limit;

	return {
		repo_key: filters.repo_key,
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
	};
}
