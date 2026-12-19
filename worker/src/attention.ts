import { parseRepoStateJson, toInt } from "./db";
import { evaluateStalledPhaseAttention } from "./plan_phases";
import { evaluateStalePlanAttention } from "./plan_status";
import type { AttentionItem, AttentionThresholds, PullRequestRow, RepoState } from "./types";

const DAY_SECS = 86400;

export function defaultThresholds(defaultIntervalSecs = 1800): AttentionThresholds {
	return {
		unpushed_days: 7,
		dirty_default_days: 7,
		old_stash_days: 14,
		idle_worktree_days: 30,
		far_behind_commits: 20,
		pr_waiting_days: 3,
		stale_plan_days: 30,
		stalled_phase_days: 21,
		stale_machine_intervals: 2,
		default_scan_interval_secs: defaultIntervalSecs,
	};
}

export async function loadThresholds(
	db: D1Database,
	defaultIntervalSecs = 1800,
): Promise<AttentionThresholds> {
	const t = defaultThresholds(defaultIntervalSecs);
	const res = await db.prepare("SELECT key, value_int FROM attention_config").all<{
		key: string;
		value_int: unknown;
	}>();
	for (const row of res.results) {
		const val = toInt(row.value_int, -1);
		if (val < 0) continue;
		if (row.key === "unpushed_days") t.unpushed_days = val;
		else if (row.key === "dirty_default_days") t.dirty_default_days = val;
		else if (row.key === "old_stash_days") t.old_stash_days = val;
		else if (row.key === "idle_worktree_days") t.idle_worktree_days = val;
		else if (row.key === "far_behind_commits") t.far_behind_commits = val;
		else if (row.key === "pr_waiting_days") t.pr_waiting_days = val;
		else if (row.key === "stale_plan_days") t.stale_plan_days = val;
		else if (row.key === "stalled_phase_days") t.stalled_phase_days = val;
		else if (row.key === "stale_machine_intervals") t.stale_machine_intervals = val;
	}
	return t;
}

export function evaluateRepoAttention(
	machineId: string,
	repo: RepoState,
	nowSecs: number,
	t: AttentionThresholds,
): AttentionItem[] {
	const items: AttentionItem[] = [];
	if (repo.error) return items;

	// 1. Unpushed work (> unpushed_days)
	const unpushedCutoff = t.unpushed_days * DAY_SECS;
	const unpushedBranches = repo.branches.filter((b) => {
		const hasUnpushed =
			b.ahead_upstream > 0 ||
			(b.upstream === null && (b.name !== repo.default_branch || repo.remote_url !== null));
		if (!hasUnpushed || b.last_commit_at <= 0) return false;
		return nowSecs - b.last_commit_at >= unpushedCutoff;
	});
	if (unpushedBranches.length === 0 && repo.ahead > 0 && repo.last_commit) {
		const age = Math.max(0, nowSecs - repo.last_commit.committed_at);
		if (age >= unpushedCutoff) {
			const days = Math.floor(age / DAY_SECS);
			items.push({
				item_key: `unpushed:${machineId}:${repo.repo_key}:${repo.current_branch ?? "HEAD"}`,
				kind: "unpushed_work",
				machine_id: machineId,
				repo_key: repo.repo_key,
				ref_name: repo.current_branch,
				severity: days >= 14 ? 3 : 2,
				age_secs: age,
				reason: `${repo.ahead} unpushed commit(s) on ${repo.current_branch ?? "HEAD"} (${days}d old)`,
				computed_at: nowSecs,
			});
		}
	} else if (unpushedBranches.length <= 3) {
		for (const b of unpushedBranches) {
			const age = Math.max(0, nowSecs - b.last_commit_at);
			const days = Math.floor(age / DAY_SECS);
			items.push({
				item_key: `unpushed:${machineId}:${repo.repo_key}:${b.name}`,
				kind: "unpushed_work",
				machine_id: machineId,
				repo_key: repo.repo_key,
				ref_name: b.name,
				severity: days >= 14 ? 3 : 2,
				age_secs: age,
				reason:
					b.ahead_upstream > 0
						? `Branch ${b.name} is ${b.ahead_upstream} commit(s) ahead (${days}d old)`
						: `Local branch ${b.name} has no upstream (${days}d old)`,
				computed_at: nowSecs,
			});
		}
	} else {
		const oldest = Math.min(...unpushedBranches.map((b) => b.last_commit_at));
		const age = Math.max(0, nowSecs - oldest);
		const days = Math.floor(age / DAY_SECS);
		items.push({
			item_key: `unpushed:${machineId}:${repo.repo_key}:summary`,
			kind: "unpushed_work",
			machine_id: machineId,
			repo_key: repo.repo_key,
			ref_name: null,
			severity: days >= 14 ? 3 : 2,
			age_secs: age,
			reason: `${unpushedBranches.length} unpushed or local-only branches (oldest ${days}d)`,
			computed_at: nowSecs,
		});
	}

	// 2. Dirty default branch (> dirty_default_days)
	const dirtyTotal =
		repo.working_tree.staged +
		repo.working_tree.unstaged +
		repo.working_tree.untracked +
		repo.working_tree.conflicted;
	if (!repo.detached && repo.current_branch === repo.default_branch && dirtyTotal > 0) {
		const dirtyTs =
			repo.working_tree.latest_dirty_mtime ?? repo.last_commit?.committed_at ?? nowSecs;
		const age = Math.max(0, nowSecs - dirtyTs);
		if (age >= t.dirty_default_days * DAY_SECS) {
			const days = Math.floor(age / DAY_SECS);
			items.push({
				item_key: `dirty_default:${machineId}:${repo.repo_key}`,
				kind: "dirty_default_branch",
				machine_id: machineId,
				repo_key: repo.repo_key,
				ref_name: repo.default_branch,
				severity: 2,
				age_secs: age,
				reason: `${dirtyTotal} uncommitted change(s) on ${repo.default_branch} (${days}d old)`,
				computed_at: nowSecs,
			});
		}
	}

	// 3. Old stashes (> old_stash_days)
	const stashCutoff = t.old_stash_days * DAY_SECS;
	for (const stash of repo.stashes) {
		if (stash.created_at <= 0) continue;
		const age = Math.max(0, nowSecs - stash.created_at);
		if (age >= stashCutoff) {
			const days = Math.floor(age / DAY_SECS);
			items.push({
				item_key: `stash:${machineId}:${repo.repo_key}:${stash.ref_name}`,
				kind: "old_stash",
				machine_id: machineId,
				repo_key: repo.repo_key,
				ref_name: stash.ref_name,
				severity: days >= 30 ? 2 : 1,
				age_secs: age,
				reason: `${stash.ref_name}${stash.branch ? ` (${stash.branch})` : ""} is ${days}d old`,
				computed_at: nowSecs,
			});
		}
	}

	// 4. Idle worktrees (> idle_worktree_days or prunable or merged)
	const wtCutoff = t.idle_worktree_days * DAY_SECS;
	const idleWts = repo.worktrees.filter((wt) => {
		if (wt.is_main) return false;
		if (wt.prunable || wt.merged_into_default === true) return true;
		if (wt.last_commit_at !== null && wt.last_commit_at > 0) {
			return nowSecs - wt.last_commit_at >= wtCutoff;
		}
		return false;
	});
	if (idleWts.length > 0 && idleWts.length <= 5) {
		for (const wt of idleWts) {
			const age = wt.last_commit_at ? Math.max(0, nowSecs - wt.last_commit_at) : 0;
			const days = Math.floor(age / DAY_SECS);
			const why = wt.prunable
				? "prunable worktree"
				: wt.merged_into_default
					? "branch merged into default"
					: `idle ${days}d`;
			items.push({
				item_key: `worktree:${machineId}:${repo.repo_key}:${wt.path}`,
				kind: "idle_worktree",
				machine_id: machineId,
				repo_key: repo.repo_key,
				ref_name: wt.branch ?? wt.path,
				severity: wt.prunable ? 2 : 1,
				age_secs: age,
				reason: `Worktree ${wt.branch ?? wt.path}: ${why}`,
				computed_at: nowSecs,
			});
		}
	} else if (idleWts.length > 5) {
		const ages = idleWts.map((w) =>
			w.last_commit_at ? Math.max(0, nowSecs - w.last_commit_at) : 0,
		);
		const maxAge = Math.max(...ages);
		const days = Math.floor(maxAge / DAY_SECS);
		items.push({
			item_key: `worktree:${machineId}:${repo.repo_key}:summary`,
			kind: "idle_worktree",
			machine_id: machineId,
			repo_key: repo.repo_key,
			ref_name: null,
			severity: 2,
			age_secs: maxAge,
			reason: `${idleWts.length} idle, merged, or prunable worktrees (oldest ${days}d)`,
			computed_at: nowSecs,
		});
	}

	// 5. Far behind origin (> far_behind_commits)
	if (repo.default_behind_origin !== null && repo.default_behind_origin > t.far_behind_commits) {
		const age = repo.last_commit ? Math.max(0, nowSecs - repo.last_commit.committed_at) : 0;
		items.push({
			item_key: `far_behind:${machineId}:${repo.repo_key}`,
			kind: "far_behind",
			machine_id: machineId,
			repo_key: repo.repo_key,
			ref_name: repo.default_branch,
			severity: 2,
			age_secs: age,
			reason: `${repo.default_branch} is ${repo.default_behind_origin} commits behind origin`,
			computed_at: nowSecs,
		});
	}

	// 6. Loose plan files & 7. Stale open plans
	if (repo.working_tree.plan_files.length > 0) {
		const age = repo.working_tree.latest_dirty_mtime
			? Math.max(0, nowSecs - repo.working_tree.latest_dirty_mtime)
			: 0;
		items.push({
			item_key: `plan_files:${machineId}:${repo.repo_key}`,
			kind: "loose_plan_files",
			machine_id: machineId,
			repo_key: repo.repo_key,
			ref_name: repo.working_tree.plan_files[0] ?? null,
			severity: 2,
			age_secs: age,
			reason: `${repo.working_tree.plan_files.length} loose plan file(s) in tasks/ or plans/`,
			computed_at: nowSecs,
		});
	}
	items.push(...evaluateStalePlanAttention(machineId, repo, nowSecs, t.stale_plan_days));
	items.push(...evaluateStalledPhaseAttention(machineId, repo, nowSecs, t.stalled_phase_days));

	return items;
}

export function evaluatePullRequestAttention(
	pr: PullRequestRow,
	nowSecs: number,
	t: AttentionThresholds,
): AttentionItem | null {
	const age = Math.max(0, nowSecs - pr.updated_at);
	const failingChecks = pr.checks_state === "failure" || pr.checks_state === "error";
	const waitingTooLong = age >= t.pr_waiting_days * DAY_SECS;
	if (!failingChecks && !waitingTooLong) return null;

	const days = Math.floor(age / DAY_SECS);
	const reason = failingChecks
		? `PR #${pr.pr_number} has failing checks (${pr.title})`
		: `PR #${pr.pr_number} waiting ${days}d without updates (${pr.title})`;
	return {
		item_key: `pr:${pr.repo_key}:${pr.pr_number}`,
		kind: "pr_waiting",
		machine_id: "github",
		repo_key: pr.repo_key,
		ref_name: `#${pr.pr_number}`,
		severity: failingChecks ? 3 : 2,
		age_secs: age,
		reason,
		computed_at: nowSecs,
	};
}

function buildAttentionDiffStatements(
	db: D1Database,
	prevActiveKeys: string[],
	computed: AttentionItem[],
	nowSecs: number,
): D1PreparedStatement[] {
	const nextKeys = new Set(computed.map((i) => i.item_key));
	const stmts: D1PreparedStatement[] = [];
	for (const item of computed) {
		stmts.push(
			db
				.prepare(
					`INSERT INTO attention_items
           (item_key, kind, machine_id, repo_key, ref_name, severity, age_secs, reason, computed_at, first_seen_at, resolved_at)
           VALUES (?1, ?2, ?3, ?4, ?5, CAST(?6 AS INTEGER), CAST(?7 AS INTEGER), ?8, CAST(?9 AS INTEGER), CAST(?9 AS INTEGER), NULL)
           ON CONFLICT(item_key) DO UPDATE SET
             kind = excluded.kind,
             machine_id = excluded.machine_id,
             repo_key = excluded.repo_key,
             ref_name = excluded.ref_name,
             severity = excluded.severity,
             age_secs = excluded.age_secs,
             reason = excluded.reason,
             computed_at = excluded.computed_at,
             first_seen_at = CASE
               WHEN attention_items.resolved_at IS NOT NULL OR attention_items.first_seen_at IS NULL
                 THEN excluded.first_seen_at
               ELSE attention_items.first_seen_at
             END,
             resolved_at = NULL`,
				)
				.bind(
					item.item_key,
					item.kind,
					item.machine_id,
					item.repo_key,
					item.ref_name,
					item.severity,
					item.age_secs,
					item.reason,
					item.computed_at,
				),
		);
	}
	for (const oldKey of prevActiveKeys) {
		if (!nextKeys.has(oldKey)) {
			stmts.push(
				db
					.prepare(
						"UPDATE attention_items SET resolved_at = CAST(?1 AS INTEGER), computed_at = CAST(?1 AS INTEGER) WHERE item_key = ?2 AND resolved_at IS NULL",
					)
					.bind(nowSecs, oldKey),
			);
		}
	}
	return stmts;
}

export async function recomputeAttentionForMachine(
	db: D1Database,
	machineId: string,
	nowSecs: number,
	defaultIntervalSecs = 1800,
): Promise<void> {
	const t = await loadThresholds(db, defaultIntervalSecs);
	const rows = await db
		.prepare("SELECT state_json FROM latest_repo_state WHERE machine_id = ?1")
		.bind(machineId)
		.all<{ state_json: string }>();

	const computed: AttentionItem[] = [];
	for (const row of rows.results) {
		const state = parseRepoStateJson(row.state_json);
		if (state) {
			computed.push(...evaluateRepoAttention(machineId, state, nowSecs, t));
		}
	}

	const machineRow = await db
		.prepare("SELECT last_seen_at, scan_interval_secs FROM machines WHERE machine_id = ?1")
		.bind(machineId)
		.first<{ last_seen_at: unknown; scan_interval_secs: unknown }>();

	if (machineRow) {
		const lastSeen = toInt(machineRow.last_seen_at, nowSecs);
		const interval = Math.max(
			60,
			toInt(machineRow.scan_interval_secs, t.default_scan_interval_secs),
		);
		const age = Math.max(0, nowSecs - lastSeen);
		if (age > interval * t.stale_machine_intervals) {
			const mins = Math.floor(age / 60);
			computed.push({
				item_key: `stale_machine:${machineId}`,
				kind: "stale_machine",
				machine_id: machineId,
				repo_key: `machine:${machineId}`,
				ref_name: null,
				severity: 3,
				age_secs: age,
				reason: `Machine ${machineId} has not reported for ${mins}m`,
				computed_at: nowSecs,
			});
		}
	}

	const prevActive = await db
		.prepare(
			"SELECT item_key FROM attention_items WHERE machine_id = ?1 AND kind NOT IN ('pr_waiting', 'github_sync_missing') AND resolved_at IS NULL",
		)
		.bind(machineId)
		.all<{ item_key: string }>();
	const stmts = buildAttentionDiffStatements(
		db,
		prevActive.results.map((r) => r.item_key),
		computed,
		nowSecs,
	);
	if (stmts.length > 0) {
		await db.batch(stmts);
	}
}

export async function recomputeAllAttention(
	db: D1Database,
	nowSecs: number,
	defaultIntervalSecs = 1800,
): Promise<void> {
	const machines = await db
		.prepare("SELECT machine_id FROM machines")
		.all<{ machine_id: string }>();
	for (const m of machines.results) {
		await recomputeAttentionForMachine(db, m.machine_id, nowSecs, defaultIntervalSecs);
	}

	const t = await loadThresholds(db, defaultIntervalSecs);
	const prs = await db.prepare("SELECT * FROM pull_requests").all<{
		repo_key: string;
		pr_number: unknown;
		title: string;
		author: string;
		draft: unknown;
		review_state: string;
		checks_state: string;
		created_at: unknown;
		updated_at: unknown;
		url: string;
		synced_at: unknown;
	}>();

	const prevPrActive = await db
		.prepare(
			"SELECT item_key FROM attention_items WHERE kind IN ('pr_waiting', 'github_sync_missing') AND resolved_at IS NULL",
		)
		.all<{ item_key: string }>();

	const computedGlobal: AttentionItem[] = [];
	for (const row of prs.results) {
		const pr: PullRequestRow = {
			repo_key: row.repo_key,
			pr_number: toInt(row.pr_number),
			title: row.title,
			author: row.author,
			draft: toInt(row.draft) === 1,
			review_state: row.review_state,
			checks_state: row.checks_state,
			created_at: toInt(row.created_at),
			updated_at: toInt(row.updated_at),
			url: row.url,
			synced_at: toInt(row.synced_at),
		};
		const item = evaluatePullRequestAttention(pr, nowSecs, t);
		if (item) computedGlobal.push(item);
	}

	try {
		const syncRows = await db
			.prepare(
				"SELECT owner, message, updated_at FROM github_sync_status WHERE status = 'missing_installation'",
			)
			.all<{ owner: string; message: string | null; updated_at: unknown }>();
		for (const row of syncRows.results) {
			const owner = row.owner.trim().toLowerCase();
			if (!owner) continue;
			const updatedAt = toInt(row.updated_at, nowSecs);
			computedGlobal.push({
				item_key: `github_sync_missing:${owner}`,
				kind: "github_sync_missing",
				machine_id: "github",
				repo_key: `github.com/${owner}`,
				ref_name: owner,
				severity: 2,
				age_secs: Math.max(0, nowSecs - updatedAt),
				reason:
					row.message?.trim() ||
					`Install the RepoTracker GitHub App on '${owner}' to sync pull requests.`,
				computed_at: nowSecs,
			});
		}
	} catch {
		// Migration 0006 may not be applied yet in isolated unit test DBs
	}

	const stmts = buildAttentionDiffStatements(
		db,
		prevPrActive.results.map((r) => r.item_key),
		computedGlobal,
		nowSecs,
	);
	if (stmts.length > 0) {
		await db.batch(stmts);
	}
}
