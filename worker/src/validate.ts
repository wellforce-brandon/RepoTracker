import { z } from "zod";

const SNAPSHOT_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;

export function validateSnapshotId(id: string): boolean {
	return SNAPSHOT_ID_RE.test(id);
}

export const machineInfoSchema = z.object({
	machine_id: z.string().min(1).max(64),
	display_name: z.string().min(1).max(128),
	os: z.string().min(1).max(32),
	git_version: z.string().max(64).nullable(),
	app_version: z.string().min(1).max(32),
});

export const commitInfoSchema = z.object({
	sha: z.string().min(1).max(64),
	committed_at: z.number().int(),
	subject: z.string().max(1024).nullable(),
});

export const workingTreeSchema = z.object({
	staged: z.number().int().min(0),
	unstaged: z.number().int().min(0),
	untracked: z.number().int().min(0),
	conflicted: z.number().int().min(0),
	latest_dirty_mtime: z.number().int().nullable(),
	plan_files: z.array(z.string().max(512)).max(500),
});

export const worktreeStateSchema = z.object({
	path: z.string().min(1).max(1024),
	branch: z.string().max(256).nullable(),
	head: z.string().max(64).nullable(),
	is_main: z.boolean(),
	locked: z.boolean(),
	prunable: z.boolean(),
	staged: z.number().int().min(0),
	unstaged: z.number().int().min(0),
	untracked: z.number().int().min(0),
	conflicted: z.number().int().min(0),
	status_skipped: z.boolean(),
	last_commit_at: z.number().int().nullable(),
	merged_into_default: z.boolean().nullable(),
	ahead_of_default: z.number().int().min(0).nullable().optional(),
	agent_kind: z.string().max(32).nullable().optional(),
});

export const stashEntrySchema = z.object({
	index: z.number().int().min(0),
	ref_name: z.string().min(1).max(64),
	created_at: z.number().int(),
	subject: z.string().max(1024).nullable(),
	branch: z.string().max(256).nullable(),
	sha: z.string().max(64).nullable().optional(),
	files_changed: z.number().int().min(0).nullable().optional(),
	insertions: z.number().int().min(0).nullable().optional(),
	deletions: z.number().int().min(0).nullable().optional(),
	files: z.array(z.string().max(512)).max(50).optional(),
});

export const planPhaseItemSchema = z.object({
	text: z.string().max(256),
	status: z.string().max(32),
	source: z.string().max(32),
	named_file_exists: z.boolean().nullable().optional(),
});

export const planPhaseSchema = z.object({
	id: z.string().min(1).max(64),
	label: z.string().min(1).max(160),
	title: z.string().max(200),
	keyword: z.string().max(32),
	number: z.string().max(32).nullable().optional(),
	level: z.number().int().min(1).max(6),
	parent_id: z.string().max(64).nullable().optional(),
	heading_status: z.string().max(32).nullable().optional(),
	is_deferred_section: z.boolean().optional(),
	items: z.array(planPhaseItemSchema).max(500).optional(),
});

export const planEntrySchema = z.object({
	path: z.string().min(1).max(512),
	title: z.string().max(256).nullable(),
	open_tasks: z.number().int().min(0),
	done_tasks: z.number().int().min(0),
	partial_tasks: z.number().int().min(0).optional(),
	modified_at: z.number().int(),
	committed: z.boolean(),
	is_handoff: z.boolean(),
	frontmatter_status: z.string().max(64).nullable().optional(),
	body_status: z.string().max(64).nullable().optional(),
	frontmatter_branch: z.string().max(256).nullable().optional(),
	plan_id: z.string().max(160).nullable().optional(),
	source_branch: z.string().max(256).nullable().optional(),
	source_worktree: z.string().max(1024).nullable().optional(),
	open_task_items: z.array(z.string().max(256)).max(100).optional(),
	phases: z.array(planPhaseSchema).max(64).optional(),
	phase_items_truncated: z.boolean().optional(),
	frontmatter_tags: z.array(z.string().max(64)).max(16).optional(),
	keyword_tags: z.array(z.string().max(64)).max(16).optional(),
	content_hash: z.string().max(64).nullable().optional(),
	excerpt: z.string().max(2400).nullable().optional(),
});

export const branchStateSchema = z.object({
	name: z.string().min(1).max(256),
	upstream: z.string().max(256).nullable(),
	ahead_upstream: z.number().int().min(0),
	behind_upstream: z.number().int().min(0),
	upstream_gone: z.boolean(),
	ahead_default: z.number().int().min(0),
	behind_default: z.number().int().min(0),
	last_commit_at: z.number().int(),
	merged: z.boolean(),
});

export const pullSafetyVerdictSchema = z.enum([
	"up_to_date",
	"safe_fast_forward",
	"needs_stash_non_overlapping",
	"blocked_collision",
	"blocked_conflict",
	"diverged_unpushed",
	"not_on_default_branch",
	"no_remote_target",
	"unknown",
]);

export const pullSafetyReportSchema = z.object({
	target_ref: z.string().max(256).nullable(),
	verdict: pullSafetyVerdictSchema,
	safe_to_ff: z.boolean(),
	reason: z.string().max(1024),
	behind_count: z.number().int().min(0),
	ahead_count: z.number().int().min(0),
	local_staged_files: z.array(z.string().max(1024)).max(100),
	local_modified_files: z.array(z.string().max(1024)).max(100),
	local_untracked_files: z.array(z.string().max(1024)).max(100),
	local_files_truncated: z.boolean(),
	incoming_files: z.array(z.string().max(1024)).max(100),
	incoming_files_truncated: z.boolean(),
	incoming_commits: z.array(commitInfoSchema).max(20),
	overlapping_local_files: z.array(z.string().max(1024)).max(100),
	merge_tree_conflicts: z.array(z.string().max(1024)).max(100),
	stash_count: z.number().int().min(0),
});

export const repoPrepSummarySchema = z.object({
	config_present: z.boolean(),
	convention_version: z.number().int().min(0).nullable().optional(),
	local_only: z.boolean().optional(),
	counts_only: z.boolean().optional(),
	instruction_file_count: z.number().int().min(0).optional(),
	marked_block_count: z.number().int().min(0).optional(),
	coverage_report_version: z.number().int().min(0).nullable().optional(),
	coverage_report_passed: z.boolean().optional(),
	backup_dir_present: z.boolean().optional(),
	is_shared_org: z.boolean().optional(),
});

export const repoStateSchema = z.object({
	repo_key: z.string().min(1).max(512),
	name: z.string().min(1).max(256),
	path: z.string().min(1).max(1024),
	remote_url: z.string().max(1024).nullable(),
	current_branch: z.string().max(256).nullable(),
	detached: z.boolean(),
	default_branch: z.string().min(1).max(256),
	upstream: z.string().max(256).nullable(),
	ahead: z.number().int().min(0),
	behind: z.number().int().min(0),
	default_behind_origin: z.number().int().min(0).nullable(),
	default_ahead_origin: z.number().int().min(0).nullable(),
	last_commit: commitInfoSchema.nullable(),
	last_fetch_at: z.number().int().nullable(),
	working_tree: workingTreeSchema,
	worktrees: z.array(worktreeStateSchema).max(1000),
	stashes: z.array(stashEntrySchema).max(500),
	branches: z.array(branchStateSchema).max(2000),
	plans: z.array(planEntrySchema).max(1000).optional(),
	plans_truncated: z.boolean().optional(),
	changelog_versions: z.array(z.string().max(64)).max(100).optional(),
	changelog_titles: z.array(z.string().max(160)).max(120).optional(),
	recent_commits: z.array(commitInfoSchema).max(60).optional(),
	prep_summary: repoPrepSummarySchema.nullable().optional(),
	plan_parser_version: z.number().int().min(0).optional(),
	pull_safety: pullSafetyReportSchema.nullable().optional(),
	error: z.string().max(2048).nullable(),
});

export const repoBatchPayloadSchema = z.object({
	schema_version: z.literal(1),
	machine: machineInfoSchema,
	scanned_at: z.number().int().nonnegative(),
	repos: z.array(repoStateSchema).min(0).max(25),
});

export const completeSnapshotPayloadSchema = z.object({
	schema_version: z.literal(1),
	machine: machineInfoSchema,
	scanned_at: z.number().int().nonnegative(),
	duration_ms: z.number().int().min(0),
	repo_count: z.number().int().min(0),
	error_count: z.number().int().min(0),
	repo_keys: z.array(z.string().min(1).max(512)).max(2000).optional(),
});
