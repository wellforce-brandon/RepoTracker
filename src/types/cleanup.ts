import type { PlanEntry, WorktreeState } from "@/types/snapshot";

export type WorktreeBucket = "main" | "safe_to_remove" | "unique_commits" | "dirty" | "other";

export function detectWorktreeAgentKind(branch: string | null, wtPath: string): string | null {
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

export function classifyWorktreeBucket(wt: WorktreeState): WorktreeBucket {
	if (wt.is_main) return "main";
	const dirty = wt.staged + wt.unstaged + wt.untracked + wt.conflicted;
	if (dirty > 0) return "dirty";
	if (wt.prunable || (wt.merged_into_default === true && !wt.locked && !wt.status_skipped)) {
		return "safe_to_remove";
	}
	if ((wt.ahead_of_default ?? 0) > 0 || wt.merged_into_default === false) {
		return "unique_commits";
	}
	return "other";
}

export function buildWorktreeCleanupCommand(wt: WorktreeState, deleteBranch = true): string {
	if (wt.prunable) return "git worktree prune";
	const escaped = wt.path.includes(" ") ? `"${wt.path}"` : wt.path;
	if (deleteBranch && wt.branch && wt.merged_into_default === true) {
		return `git worktree remove ${escaped} && git branch -d ${wt.branch}`;
	}
	return `git worktree remove ${escaped}`;
}

export interface StashInspection {
	ref_name: string;
	sha: string;
	subject: string;
	stat: string;
	diff: string;
	diff_truncated: boolean;
	files_changed: number;
	insertions: number;
	deletions: number;
	files: string[];
}

export interface DropStashOutcome {
	dropped: boolean;
	ref_name: string;
	sha: string;
	remaining_stashes: number;
}

export interface RemoveWorktreeOutcome {
	removed: boolean;
	worktree_path: string;
	pruned_only: boolean;
	branch_deleted: string | null;
	branch_delete_note: string | null;
}

export interface BatchWorktreeItemResult {
	worktree_path: string;
	status: string;
	branch_deleted: string | null;
	message: string;
}

export interface BatchCleanupWorktreesOutcome {
	total: number;
	removed_count: number;
	skipped_count: number;
	error_count: number;
	results: BatchWorktreeItemResult[];
}

export interface DeleteBranchOutcome {
	deleted: boolean;
	branch_name: string;
	message: string;
}

export interface WorkerAttentionChangeItem {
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
	pinned?: boolean;
}

export interface WorkerAttentionChangesResponse {
	since: number;
	appeared: WorkerAttentionChangeItem[];
	resolved: WorkerAttentionChangeItem[];
	appeared_count: number;
	resolved_count: number;
	server_time: number;
}

export interface WorkerAttentionSnooze {
	item_key: string;
	snoozed_until: number;
	reason: string;
	snoozed_by: string;
	snoozed_at: number;
}

export interface WorkerPlanItem extends PlanEntry {
	machine_id: string;
	repo_key: string;
	repo_name: string;
	pinned: boolean;
}

export interface WorkerPlansSummary {
	total: number;
	with_open_tasks: number;
	uncommitted: number;
	committed: number;
	handoffs_excluded: number;
}

export interface WorkerPlansResponse {
	plans: WorkerPlanItem[];
	summary: WorkerPlansSummary;
	next_cursor: string | null;
}
