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

export type PlanStatus =
	| "active"
	| "done"
	| "dropped"
	| "parked"
	| "superseded"
	| "stale"
	| "reference"
	| "unknown";

export type WritablePlanStatus = "active" | "done" | "dropped" | "parked" | "superseded";

export interface WorkerPlanFamilyMember {
	path: string;
	role: string;
	title: string | null;
	open_tasks: number;
	done_tasks: number;
	modified_at: number;
	committed: boolean;
}

export interface PlanStatusUpdateOutcome {
	path: string;
	previous_status: string | null;
	new_status: string;
	added_frontmatter: boolean;
}

export interface PlanFileContent {
	path: string;
	full_path: string;
	content: string;
	size_bytes: number;
	truncated: boolean;
}

export type PlanCleanupGitState =
	| "committed_clean"
	| "committed_modified"
	| "staged_new"
	| "untracked"
	| "not_git";

export interface PlanCleanupInspection {
	path: string;
	git_state: PlanCleanupGitState;
	recoverable_from_git: boolean;
	archive_target_path: string;
	already_archived: boolean;
	size_bytes: number;
}

export interface PlanArchiveOutcome {
	source_path: string;
	archive_path: string;
}

export interface PlanDeleteOutcome {
	path: string;
	deleted: boolean;
	git_state: PlanCleanupGitState;
	recoverable_from_git: boolean;
}

const VALID_PLAN_CLEANUP_GIT_STATES: ReadonlySet<string> = new Set([
	"committed_clean",
	"committed_modified",
	"staged_new",
	"untracked",
	"not_git",
]);

export function isPlanCleanupInspection(value: unknown): value is PlanCleanupInspection {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const rec = value as Record<string, unknown>;
	return (
		typeof rec.path === "string" &&
		typeof rec.git_state === "string" &&
		VALID_PLAN_CLEANUP_GIT_STATES.has(rec.git_state) &&
		typeof rec.recoverable_from_git === "boolean" &&
		typeof rec.archive_target_path === "string" &&
		typeof rec.already_archived === "boolean" &&
		typeof rec.size_bytes === "number"
	);
}

export function isPlanArchiveOutcome(value: unknown): value is PlanArchiveOutcome {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const rec = value as Record<string, unknown>;
	return typeof rec.source_path === "string" && typeof rec.archive_path === "string";
}

export function isPlanDeleteOutcome(value: unknown): value is PlanDeleteOutcome {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const rec = value as Record<string, unknown>;
	return (
		typeof rec.path === "string" &&
		typeof rec.deleted === "boolean" &&
		typeof rec.git_state === "string" &&
		VALID_PLAN_CLEANUP_GIT_STATES.has(rec.git_state) &&
		typeof rec.recoverable_from_git === "boolean"
	);
}

export function isPlanStatusUpdateOutcome(value: unknown): value is PlanStatusUpdateOutcome {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const rec = value as Record<string, unknown>;
	return (
		typeof rec.path === "string" &&
		(rec.previous_status === null || typeof rec.previous_status === "string") &&
		typeof rec.new_status === "string" &&
		typeof rec.added_frontmatter === "boolean"
	);
}

export function isPlanFileContent(value: unknown): value is PlanFileContent {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const rec = value as Record<string, unknown>;
	return (
		typeof rec.path === "string" &&
		typeof rec.full_path === "string" &&
		typeof rec.content === "string" &&
		typeof rec.size_bytes === "number" &&
		typeof rec.truncated === "boolean"
	);
}

export interface WorkerCurrentPhaseSummary {
	id: string;
	label: string;
	title: string;
	status: string;
	percent_done: number;
}

export interface WorkerEvaluatedPhaseItem {
	text: string;
	status: string;
	source: string;
	confidence: number;
	likely_done_hint?: boolean;
}

export interface WorkerEvaluatedPhase {
	id: string;
	label: string;
	title: string;
	keyword: string;
	number?: string | null;
	level: number;
	parent_id?: string | null;
	status: string;
	source: string;
	confidence: number;
	complete_count: number;
	countable_count: number;
	deferred_count: number;
	ignored_count: number;
	percent_done: number;
	evidence_note?: string | null;
	items: WorkerEvaluatedPhaseItem[];
}

export interface WorkerPlanItem extends PlanEntry {
	machine_id: string;
	repo_key: string;
	repo_name: string;
	pinned: boolean;
	status?: PlanStatus | string | null;
	status_source?: string | null;
	status_confidence?: number | null;
	linked_branch?: string | null;
	linked_pr?: number | null;
	family_slug?: string | null;
	family_members?: WorkerPlanFamilyMember[];
	plans_truncated?: boolean;
	phase_count?: number;
	completed_phases?: number;
	percent_done?: number | null;
	current_phase?: WorkerCurrentPhaseSummary | null;
	evidence_badge?: string | null;
	evaluated_phases?: WorkerEvaluatedPhase[];
	tags?: string[];
	tag_source?: string;
	needs_review?: boolean;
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
