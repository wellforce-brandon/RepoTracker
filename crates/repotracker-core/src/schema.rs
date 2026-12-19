use schemars::schema::RootSchema;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

pub const SNAPSHOT_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct Snapshot {
    pub schema_version: u32,
    pub snapshot_id: String,
    pub machine: MachineInfo,
    pub scanned_at: i64,
    pub duration_ms: u64,
    pub repo_count: usize,
    pub error_count: usize,
    pub repos: Vec<RepoState>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct MachineInfo {
    pub machine_id: String,
    pub display_name: String,
    pub os: String,
    pub git_version: Option<String>,
    pub app_version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct RepoState {
    pub repo_key: String,
    pub name: String,
    pub path: String,
    pub remote_url: Option<String>,
    pub current_branch: Option<String>,
    pub detached: bool,
    pub default_branch: String,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub default_behind_origin: Option<u32>,
    pub default_ahead_origin: Option<u32>,
    pub last_commit: Option<CommitInfo>,
    pub last_fetch_at: Option<i64>,
    pub working_tree: WorkingTree,
    pub worktrees: Vec<WorktreeState>,
    pub stashes: Vec<StashEntry>,
    pub branches: Vec<BranchState>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub plans: Vec<PlanEntry>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub plans_truncated: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub changelog_versions: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub changelog_titles: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub recent_commits: Vec<CommitInfo>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prep_summary: Option<RepoPrepSummary>,
    #[serde(default, skip_serializing_if = "is_zero_u32")]
    pub plan_parser_version: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pull_safety: Option<PullSafetyReport>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PullSafetyVerdict {
    UpToDate,
    SafeFastForward,
    NeedsStashNonOverlapping,
    BlockedCollision,
    BlockedConflict,
    DivergedUnpushed,
    NotOnDefaultBranch,
    NoRemoteTarget,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct PullSafetyReport {
    pub target_ref: Option<String>,
    pub verdict: PullSafetyVerdict,
    pub safe_to_ff: bool,
    pub reason: String,
    pub behind_count: u32,
    pub ahead_count: u32,
    pub local_staged_files: Vec<String>,
    pub local_modified_files: Vec<String>,
    pub local_untracked_files: Vec<String>,
    pub local_files_truncated: bool,
    pub incoming_files: Vec<String>,
    pub incoming_files_truncated: bool,
    pub incoming_commits: Vec<CommitInfo>,
    pub overlapping_local_files: Vec<String>,
    pub merge_tree_conflicts: Vec<String>,
    pub stash_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct CommitInfo {
    pub sha: String,
    pub committed_at: i64,
    pub subject: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct WorkingTree {
    pub staged: u32,
    pub unstaged: u32,
    pub untracked: u32,
    pub conflicted: u32,
    pub latest_dirty_mtime: Option<i64>,
    pub plan_files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct WorktreeState {
    pub path: String,
    pub branch: Option<String>,
    pub head: Option<String>,
    pub is_main: bool,
    pub locked: bool,
    pub prunable: bool,
    pub staged: u32,
    pub unstaged: u32,
    pub untracked: u32,
    pub conflicted: u32,
    pub status_skipped: bool,
    pub last_commit_at: Option<i64>,
    pub merged_into_default: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ahead_of_default: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent_kind: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct StashEntry {
    pub index: u32,
    pub ref_name: String,
    pub created_at: i64,
    pub subject: Option<String>,
    pub branch: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub files_changed: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub insertions: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deletions: Option<u32>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct RepoPrepSummary {
    pub config_present: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub convention_version: Option<u32>,
    #[serde(default)]
    pub local_only: bool,
    #[serde(default)]
    pub counts_only: bool,
    #[serde(default)]
    pub instruction_file_count: u32,
    #[serde(default)]
    pub marked_block_count: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub coverage_report_version: Option<u32>,
    #[serde(default)]
    pub coverage_report_passed: bool,
    #[serde(default)]
    pub backup_dir_present: bool,
    #[serde(default)]
    pub is_shared_org: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct PlanPhaseItem {
    pub text: String,
    pub status: String,
    pub source: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub named_file_exists: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct PlanPhase {
    pub id: String,
    pub label: String,
    pub title: String,
    pub keyword: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub number: Option<String>,
    pub level: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub heading_status: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub is_deferred_section: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub items: Vec<PlanPhaseItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct PlanEntry {
    pub path: String,
    pub title: Option<String>,
    pub open_tasks: u32,
    pub done_tasks: u32,
    #[serde(default, skip_serializing_if = "is_zero_u32")]
    pub partial_tasks: u32,
    pub modified_at: i64,
    pub committed: bool,
    pub is_handoff: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub frontmatter_status: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub body_status: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub frontmatter_branch: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_branch: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_worktree: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub open_task_items: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub phases: Vec<PlanPhase>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub phase_items_truncated: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub frontmatter_tags: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub keyword_tags: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content_hash: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub excerpt: Option<String>,
}

fn is_false(v: &bool) -> bool {
    !*v
}

fn is_zero_u32(v: &u32) -> bool {
    *v == 0
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct BranchState {
    pub name: String,
    pub upstream: Option<String>,
    pub ahead_upstream: u32,
    pub behind_upstream: u32,
    pub upstream_gone: bool,
    pub ahead_default: u32,
    pub behind_default: u32,
    pub last_commit_at: i64,
    pub merged: bool,
}

pub fn snapshot_json_schema() -> RootSchema {
    schemars::schema_for!(Snapshot)
}
