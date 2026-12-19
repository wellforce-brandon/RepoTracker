export interface Env {
	DB: D1Database;
	MACHINE_TOKENS_JSON?: string;
	MCP_TOKEN_HASH?: string;
	GITHUB_TOKEN?: string;
	GITHUB_APP_ID?: string;
	GITHUB_APP_PRIVATE_KEY?: string;
	ALLOW_STATIC_TOKENS?: string;
	ADMIN_MACHINE_IDS?: string;
	ALLOWED_HOSTNAMES?: string;
	DEFAULT_SCAN_INTERVAL_SECS?: string;
	REPO_ALIASES_JSON?: string;
	CONVENTION_VERSION?: string;
}

export interface MachineInfo {
	machine_id: string;
	display_name: string;
	os: string;
	git_version: string | null;
	app_version: string;
}

export interface CommitInfo {
	sha: string;
	committed_at: number;
	subject: string | null;
}

export interface WorkingTree {
	staged: number;
	unstaged: number;
	untracked: number;
	conflicted: number;
	latest_dirty_mtime: number | null;
	plan_files: string[];
}

export interface WorktreeState {
	path: string;
	branch: string | null;
	head: string | null;
	is_main: boolean;
	locked: boolean;
	prunable: boolean;
	staged: number;
	unstaged: number;
	untracked: number;
	conflicted: number;
	status_skipped: boolean;
	last_commit_at: number | null;
	merged_into_default: boolean | null;
	ahead_of_default?: number | null;
	agent_kind?: string | null;
}

export interface StashEntry {
	index: number;
	ref_name: string;
	created_at: number;
	subject: string | null;
	branch: string | null;
	sha?: string | null;
	files_changed?: number | null;
	insertions?: number | null;
	deletions?: number | null;
	files?: string[];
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

export type PlanStatusSource =
	| "frontmatter"
	| "status_line"
	| "checkboxes"
	| "merged_branch"
	| "merged_pr"
	| "changelog"
	| "age"
	| "path"
	| "unknown";

export type PlanFamilyRole = "plan" | "spec" | "handoff";

export interface PlanFamilyMember {
	path: string;
	role: PlanFamilyRole;
	title: string | null;
	open_tasks: number;
	done_tasks: number;
	modified_at: number;
	committed: boolean;
}

export type PhaseItemStatus =
	| "complete"
	| "incomplete"
	| "in_progress"
	| "deferred"
	| "ignored"
	| "unknown";

export type PhaseStatus =
	| "complete"
	| "in_progress"
	| "not_started"
	| "deferred"
	| "ignored"
	| "unknown";

export type PhaseEvidenceSource =
	| "text"
	| "heading"
	| "table"
	| "section"
	| "branch"
	| "pr"
	| "commit"
	| "changelog"
	| "file_exists";

export interface PlanPhaseItem {
	text: string;
	status: string;
	source: string;
	named_file_exists?: boolean | null;
}

export interface PlanPhase {
	id: string;
	label: string;
	title: string;
	keyword: string;
	number?: string | null;
	level: number;
	parent_id?: string | null;
	heading_status?: string | null;
	is_deferred_section?: boolean;
	items?: PlanPhaseItem[];
}

export interface PlanEntry {
	path: string;
	title: string | null;
	open_tasks: number;
	done_tasks: number;
	partial_tasks?: number;
	modified_at: number;
	committed: boolean;
	is_handoff: boolean;
	frontmatter_status?: string | null;
	body_status?: string | null;
	frontmatter_branch?: string | null;
	plan_id?: string | null;
	source_branch?: string | null;
	source_worktree?: string | null;
	open_task_items?: string[];
	phases?: PlanPhase[];
	phase_items_truncated?: boolean;
	frontmatter_tags?: string[];
	keyword_tags?: string[];
	content_hash?: string | null;
	excerpt?: string | null;
}

export interface BranchState {
	name: string;
	upstream: string | null;
	ahead_upstream: number;
	behind_upstream: number;
	upstream_gone: boolean;
	ahead_default: number;
	behind_default: number;
	last_commit_at: number;
	merged: boolean;
}

export type PullSafetyVerdict =
	| "up_to_date"
	| "safe_fast_forward"
	| "needs_stash_non_overlapping"
	| "blocked_collision"
	| "blocked_conflict"
	| "diverged_unpushed"
	| "not_on_default_branch"
	| "no_remote_target"
	| "unknown";

export interface PullSafetyReport {
	target_ref: string | null;
	verdict: PullSafetyVerdict;
	safe_to_ff: boolean;
	reason: string;
	behind_count: number;
	ahead_count: number;
	local_staged_files: string[];
	local_modified_files: string[];
	local_untracked_files: string[];
	local_files_truncated: boolean;
	incoming_files: string[];
	incoming_files_truncated: boolean;
	incoming_commits: CommitInfo[];
	overlapping_local_files: string[];
	merge_tree_conflicts: string[];
	stash_count: number;
}

export interface RepoPrepSummary {
	config_present: boolean;
	convention_version?: number | null;
	local_only?: boolean;
	counts_only?: boolean;
	instruction_file_count?: number;
	marked_block_count?: number;
	coverage_report_version?: number | null;
	coverage_report_passed?: boolean;
	backup_dir_present?: boolean;
	is_shared_org?: boolean;
}

export interface RepoState {
	repo_key: string;
	name: string;
	path: string;
	remote_url: string | null;
	current_branch: string | null;
	detached: boolean;
	default_branch: string;
	upstream: string | null;
	ahead: number;
	behind: number;
	default_behind_origin: number | null;
	default_ahead_origin: number | null;
	last_commit: CommitInfo | null;
	last_fetch_at: number | null;
	working_tree: WorkingTree;
	worktrees: WorktreeState[];
	stashes: StashEntry[];
	branches: BranchState[];
	plans?: PlanEntry[];
	plans_truncated?: boolean;
	changelog_versions?: string[];
	changelog_titles?: string[];
	recent_commits?: CommitInfo[];
	prep_summary?: RepoPrepSummary | null;
	plan_parser_version?: number;
	pull_safety?: PullSafetyReport | null;
	error: string | null;
}

export interface PullRequestRow {
	repo_key: string;
	pr_number: number;
	title: string;
	author: string;
	draft: boolean;
	review_state: string;
	checks_state: string;
	created_at: number;
	updated_at: number;
	url: string;
	synced_at: number;
}

export interface MergedPullRequestRow {
	repo_key: string;
	pr_number: number;
	title: string;
	head_ref_name: string | null;
	merged_at: number;
	url: string;
	synced_at: number;
}

export type AttentionKind =
	| "unpushed_work"
	| "dirty_default_branch"
	| "old_stash"
	| "idle_worktree"
	| "far_behind"
	| "loose_plan_files"
	| "stale_plan"
	| "stalled_phase"
	| "pr_waiting"
	| "stale_machine"
	| "github_sync_missing";

export interface AttentionItem {
	item_key: string;
	kind: AttentionKind;
	machine_id: string;
	repo_key: string;
	ref_name: string | null;
	severity: number;
	age_secs: number;
	reason: string;
	computed_at: number;
	first_seen_at?: number;
	resolved_at?: number | null;
}

export interface AttentionThresholds {
	unpushed_days: number;
	dirty_default_days: number;
	old_stash_days: number;
	idle_worktree_days: number;
	far_behind_commits: number;
	pr_waiting_days: number;
	stale_plan_days: number;
	stalled_phase_days: number;
	stale_machine_intervals: number;
	default_scan_interval_secs: number;
}
