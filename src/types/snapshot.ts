import type { RepoRow, SyncStatus } from "@/hooks/useRepos";
import type { RepoPrepSummary } from "@/types/prep";
import { isPullSafetyReport, type PullSafetyReport } from "@/types/pull-safety";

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

export interface MachineInfo {
	machine_id: string;
	display_name: string;
	os: string;
	git_version: string | null;
	app_version: string;
}

export interface Snapshot {
	schema_version: number;
	snapshot_id: string;
	machine: MachineInfo;
	scanned_at: number;
	duration_ms: number;
	repo_count: number;
	error_count: number;
	repos: RepoState[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
	return typeof value === "string";
}

function isNullableString(value: unknown): value is string | null {
	return value === null || typeof value === "string";
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function isNullableNumber(value: unknown): value is number | null {
	return value === null || isFiniteNumber(value);
}

function isBoolean(value: unknown): value is boolean {
	return typeof value === "boolean";
}

function isNullableBoolean(value: unknown): value is boolean | null {
	return value === null || typeof value === "boolean";
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every(isString);
}

export function isCommitInfo(value: unknown): value is CommitInfo {
	if (!isRecord(value)) return false;
	return (
		isString(value.sha) &&
		isFiniteNumber(value.committed_at) &&
		(value.subject === undefined || isNullableString(value.subject))
	);
}

export function isWorkingTree(value: unknown): value is WorkingTree {
	if (!isRecord(value)) return false;
	return (
		isFiniteNumber(value.staged) &&
		isFiniteNumber(value.unstaged) &&
		isFiniteNumber(value.untracked) &&
		isFiniteNumber(value.conflicted) &&
		(value.latest_dirty_mtime === undefined || isNullableNumber(value.latest_dirty_mtime)) &&
		isStringArray(value.plan_files)
	);
}

export function isWorktreeState(value: unknown): value is WorktreeState {
	if (!isRecord(value)) return false;
	return (
		isString(value.path) &&
		(value.branch === undefined || isNullableString(value.branch)) &&
		(value.head === undefined || isNullableString(value.head)) &&
		isBoolean(value.is_main) &&
		isBoolean(value.locked) &&
		isBoolean(value.prunable) &&
		isFiniteNumber(value.staged) &&
		isFiniteNumber(value.unstaged) &&
		isFiniteNumber(value.untracked) &&
		isFiniteNumber(value.conflicted) &&
		isBoolean(value.status_skipped) &&
		(value.last_commit_at === undefined || isNullableNumber(value.last_commit_at)) &&
		(value.merged_into_default === undefined || isNullableBoolean(value.merged_into_default))
	);
}

export function isStashEntry(value: unknown): value is StashEntry {
	if (!isRecord(value)) return false;
	return (
		isFiniteNumber(value.index) &&
		isString(value.ref_name) &&
		isFiniteNumber(value.created_at) &&
		(value.subject === undefined || isNullableString(value.subject)) &&
		(value.branch === undefined || isNullableString(value.branch))
	);
}

export function isBranchState(value: unknown): value is BranchState {
	if (!isRecord(value)) return false;
	return (
		isString(value.name) &&
		(value.upstream === undefined || isNullableString(value.upstream)) &&
		isFiniteNumber(value.ahead_upstream) &&
		isFiniteNumber(value.behind_upstream) &&
		isBoolean(value.upstream_gone) &&
		isFiniteNumber(value.ahead_default) &&
		isFiniteNumber(value.behind_default) &&
		isFiniteNumber(value.last_commit_at) &&
		isBoolean(value.merged)
	);
}

export function isRepoState(value: unknown): value is RepoState {
	if (!isRecord(value)) return false;
	return (
		isString(value.repo_key) &&
		isString(value.name) &&
		isString(value.path) &&
		(value.remote_url === undefined || isNullableString(value.remote_url)) &&
		(value.current_branch === undefined || isNullableString(value.current_branch)) &&
		isBoolean(value.detached) &&
		isString(value.default_branch) &&
		(value.upstream === undefined || isNullableString(value.upstream)) &&
		isFiniteNumber(value.ahead) &&
		isFiniteNumber(value.behind) &&
		(value.default_behind_origin === undefined || isNullableNumber(value.default_behind_origin)) &&
		(value.default_ahead_origin === undefined || isNullableNumber(value.default_ahead_origin)) &&
		(value.last_commit === undefined ||
			value.last_commit === null ||
			isCommitInfo(value.last_commit)) &&
		(value.last_fetch_at === undefined || isNullableNumber(value.last_fetch_at)) &&
		isWorkingTree(value.working_tree) &&
		Array.isArray(value.worktrees) &&
		value.worktrees.every(isWorktreeState) &&
		Array.isArray(value.stashes) &&
		value.stashes.every(isStashEntry) &&
		Array.isArray(value.branches) &&
		value.branches.every(isBranchState) &&
		(value.pull_safety === undefined ||
			value.pull_safety === null ||
			isPullSafetyReport(value.pull_safety)) &&
		(value.error === undefined || isNullableString(value.error))
	);
}

export function isMachineInfo(value: unknown): value is MachineInfo {
	if (!isRecord(value)) return false;
	return (
		isString(value.machine_id) &&
		isString(value.display_name) &&
		isString(value.os) &&
		(value.git_version === undefined || isNullableString(value.git_version)) &&
		isString(value.app_version)
	);
}

export function isSnapshot(value: unknown): value is Snapshot {
	if (!isRecord(value)) return false;
	return (
		isFiniteNumber(value.schema_version) &&
		isString(value.snapshot_id) &&
		isMachineInfo(value.machine) &&
		isFiniteNumber(value.scanned_at) &&
		isFiniteNumber(value.duration_ms) &&
		isFiniteNumber(value.repo_count) &&
		isFiniteNumber(value.error_count) &&
		Array.isArray(value.repos) &&
		value.repos.every(isRepoState)
	);
}

export function computeSyncStatusFromRepoState(repo: RepoState): SyncStatus {
	if (repo.error) return "unknown";
	if (repo.ahead > 0 && repo.behind > 0) return "diverged";
	if (repo.ahead > 0) return "ahead";
	if (repo.behind > 0) return "behind";
	if (repo.upstream || (repo.remote_url && repo.default_behind_origin !== null)) {
		return "synced";
	}
	return "local_only";
}

export function workingTreeDirtyCount(tree: WorkingTree): number {
	return tree.staged + tree.unstaged + tree.untracked + tree.conflicted;
}

export function repoStateToRepoRow(repo: RepoState, index: number): RepoRow {
	const dirtyCount = workingTreeDirtyCount(repo.working_tree);
	const lastCommitDate = repo.last_commit
		? new Date(repo.last_commit.committed_at * 1000).toISOString()
		: null;

	return {
		id: -(index + 1),
		name: repo.name,
		localPath: repo.path,
		githubUrl: repo.remote_url?.startsWith("https://github.com/")
			? repo.remote_url.replace(/\.git$/, "")
			: null,
		defaultBranch: repo.default_branch,
		currentBranch: repo.detached ? "(detached)" : repo.current_branch,
		syncStatus: computeSyncStatusFromRepoState(repo),
		aheadCount: repo.ahead,
		behindCount: repo.behind,
		hasUncommitted: dirtyCount > 0,
		lastCommitDate,
		lastCommitMessage: repo.last_commit?.subject ?? null,
		primaryLanguage: null,
		description: null,
		cloneUrl: repo.remote_url,
		notes: null,
		tags: [],
		repoKey: repo.repo_key,
		detached: repo.detached,
		upstream: repo.upstream,
		defaultBehindOrigin: repo.default_behind_origin,
		defaultAheadOrigin: repo.default_ahead_origin,
		lastCommitSha: repo.last_commit?.sha ?? null,
		lastFetchAt: repo.last_fetch_at,
		workingTree: repo.working_tree,
		worktrees: repo.worktrees,
		stashes: repo.stashes,
		branches: repo.branches,
		plans: repo.plans ?? [],
		plansTruncated: repo.plans_truncated ?? false,
		prepSummary: repo.prep_summary ?? null,
		pullSafety: repo.pull_safety ?? null,
		probeError: repo.error,
		isRemote: true,
	};
}

export function enrichLocalRepoRow(row: RepoRow, state: RepoState | undefined): RepoRow {
	if (!state) return row;
	const dirtyCount = workingTreeDirtyCount(state.working_tree);
	return {
		...row,
		currentBranch: state.detached ? "(detached)" : state.current_branch,
		syncStatus: computeSyncStatusFromRepoState(state),
		aheadCount: state.ahead,
		behindCount: state.behind,
		hasUncommitted: dirtyCount > 0,
		lastCommitDate: state.last_commit
			? new Date(state.last_commit.committed_at * 1000).toISOString()
			: row.lastCommitDate,
		lastCommitMessage: state.last_commit ? state.last_commit.subject : row.lastCommitMessage,
		repoKey: state.repo_key,
		detached: state.detached,
		upstream: state.upstream,
		defaultBehindOrigin: state.default_behind_origin,
		defaultAheadOrigin: state.default_ahead_origin,
		lastCommitSha: state.last_commit?.sha ?? null,
		lastFetchAt: state.last_fetch_at,
		workingTree: state.working_tree,
		worktrees: state.worktrees,
		stashes: state.stashes,
		branches: state.branches,
		plans: state.plans ?? [],
		plansTruncated: state.plans_truncated ?? false,
		prepSummary: state.prep_summary ?? null,
		pullSafety: state.pull_safety ?? null,
		probeError: state.error,
		isRemote: false,
	};
}
