mod admin_commands;
mod agent_commands;
mod cleanup_commands;
mod commands;
mod pins_commands;
mod prep_commands;
mod pull_commands;
mod t3_commands;

use std::path::PathBuf;
use std::process::ExitCode;

use clap::{Args, Parser, Subcommand};
use repotracker_core::schema::snapshot_json_schema;

#[derive(Parser)]
#[command(name = "repotracker", version, about = "Cross-machine Git repository scanner")]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Scan repositories and output JSON, a summary, or push to server
    Scan(ScanArgs),
    /// Manage the local snapshot outbox
    Outbox(OutboxArgs),
    /// Inspect or update scanner configuration
    Config(ConfigArgs),
    /// Manage the machine bearer token (never stored in config.json)
    Token(TokenArgs),
    /// Enroll this machine with a Worker using a one-time pairing code
    Pair(PairArgs),
    /// Manage connected machines and pairing codes on the Worker
    Machines(MachinesArgs),
    /// Poll the Worker for allowlisted remote safe actions (pull_safe, rescan)
    Agent(AgentArgs),
    /// List, trigger, or cancel remote jobs across paired machines
    Jobs(JobsArgs),
    /// List, add, or remove synced pinned/favorite repositories
    Pins(PinsArgs),
    /// Review out-of-sync repositories read-only to check whether pulling is safe
    ReviewPull(ReviewPullArgs),
    /// Fast-forward cleanly eligible behind repositories (dry-run unless --apply is set)
    PullSafe(PullSafeArgs),
    /// Print a deterministic AI resolution handoff brief for a repository
    Handoff(HandoffArgs),
    /// List Markdown plan files in tasks/ and plans/ with open checkbox counts
    Plans(PlansArgs),
    /// Inspect stashes or safely clean up merged worktrees, branches, and stashes (dry-run by default)
    Cleanup(CleanupArgs),
    /// Inspect local T3 Code CLI integration status
    T3(t3_commands::T3Args),
    /// Scan, generate handoffs, or verify RepoTracker Prep conventions
    Prep(prep_commands::PrepArgs),
    /// Print the snapshot JSON Schema to stdout
    Schema,
}

#[derive(Args)]
pub struct ScanArgs {
    /// Output the snapshot as JSON to stdout
    #[arg(long)]
    pub json: bool,
    /// Print compact single-line JSON instead of pretty JSON
    #[arg(long)]
    pub compact: bool,
    /// Queue snapshot in outbox and push to configured server
    #[arg(long)]
    pub push: bool,
    /// Scan a single repository path instead of configured roots
    #[arg(long, value_name = "PATH")]
    pub repo: Option<PathBuf>,
    /// Override scan roots for this run
    #[arg(long = "root", value_name = "PATH")]
    pub roots: Vec<PathBuf>,
    /// Run git fetch --quiet before probing (off by default)
    #[arg(long)]
    pub fetch: bool,
    /// Override machine_id
    #[arg(long)]
    pub machine: Option<String>,
    /// Override display_name
    #[arg(long)]
    pub display_name: Option<String>,
    /// Additional paths or folder segments to exclude
    #[arg(long = "exclude")]
    pub excludes: Vec<String>,
    /// Omit commit and stash subjects from output
    #[arg(long)]
    pub redact_subjects: bool,
    /// Pass -c safe.directory=* to git (off by default)
    #[arg(long)]
    pub safe_directory: bool,
}

#[derive(Args)]
pub struct OutboxArgs {
    #[command(subcommand)]
    pub action: OutboxAction,
}

#[derive(Subcommand)]
pub enum OutboxAction {
    /// List queued snapshots oldest first
    List,
    /// Flush queued snapshots to the configured server
    Flush,
}

#[derive(Args)]
pub struct ConfigArgs {
    #[command(subcommand)]
    pub action: ConfigAction,
}

#[derive(Subcommand)]
pub enum ConfigAction {
    /// Show the current configuration
    Show,
    /// Update scalar configuration values
    Set(ConfigSetArgs),
    /// Add a scan root directory
    AddRoot { path: PathBuf },
    /// Remove a scan root directory
    RemoveRoot { path: PathBuf },
    /// Add an excluded path or segment
    AddExclude { pattern: String },
    /// Remove an excluded path or segment
    RemoveExclude { pattern: String },
    /// Redact commit and stash subjects for a repo (repo_key or name)
    AddRedactRepo { repo: String },
    /// Stop redacting commit and stash subjects for a repo
    RemoveRedactRepo { repo: String },
    /// Opt a repo into periodic light git fetch during scans (repo_key or name)
    AddAutoFetch { repo: String },
    /// Remove a repo from periodic light git fetch during scans
    RemoveAutoFetch { repo: String },
}

#[derive(Args)]
pub struct ConfigSetArgs {
    #[arg(long)]
    pub machine: Option<String>,
    #[arg(long)]
    pub display_name: Option<String>,
    #[arg(long)]
    pub server_url: Option<String>,
    #[arg(long)]
    pub clear_server_url: bool,
    #[arg(long)]
    pub max_depth: Option<usize>,
    #[arg(long)]
    pub redact_subjects: Option<bool>,
    #[arg(long)]
    pub allow_remote_actions: Option<bool>,
    #[arg(long)]
    pub auto_fetch_interval_hours: Option<u32>,
}

#[derive(Args)]
pub struct TokenArgs {
    #[command(subcommand)]
    pub action: TokenAction,
}

#[derive(Subcommand)]
pub enum TokenAction {
    /// Show whether a bearer token is configured (env, keychain, or none)
    Status,
    /// Print lowercase SHA-256 hex hash of the configured bearer token
    Hash,
    /// Read bearer token from stdin and save in OS keychain
    Set,
    /// Remove bearer token from OS keychain
    Clear,
}

#[derive(Args)]
pub struct PairArgs {
    /// Worker base URL (e.g. https://repotracker.your-subdomain.workers.dev)
    pub server_url: String,
    /// One-time pairing code (RT-XXXX-XXXX-XXXX)
    pub code: String,
    /// Override machine_id slug for this host
    #[arg(long)]
    pub machine: Option<String>,
    /// Override display name for this host
    #[arg(long)]
    pub display_name: Option<String>,
}

#[derive(Args)]
pub struct MachinesArgs {
    #[command(subcommand)]
    pub action: MachinesAction,
}

#[derive(Subcommand)]
pub enum MachinesAction {
    /// List connected machines from the Worker
    List,
    /// Generate a short-lived one-time pairing code for a new machine
    PairCode {
        #[arg(long)]
        machine: Option<String>,
        #[arg(long)]
        display_name: Option<String>,
        #[arg(long)]
        minutes: Option<u32>,
    },
    /// Revoke all D1-issued tokens for a machine
    Revoke { machine_id: String },
    /// Remove a connected machine and purge its Worker data
    Remove { machine_id: String },
}

#[derive(Args)]
pub struct AgentArgs {
    #[command(subcommand)]
    pub action: AgentAction,
}

#[derive(Subcommand)]
pub enum AgentAction {
    /// Run the background poll loop (or poll once with --once)
    Run {
        /// Poll interval in seconds (clamped 10..3600)
        #[arg(long, default_value_t = 30)]
        interval_secs: u64,
        /// Perform a single poll cycle and exit
        #[arg(long)]
        once: bool,
    },
}

#[derive(Args)]
pub struct JobsArgs {
    #[command(subcommand)]
    pub action: JobsAction,
}

#[derive(Subcommand)]
pub enum JobsAction {
    /// List remote jobs newest first
    List {
        #[arg(long)]
        machine: Option<String>,
        #[arg(long)]
        status: Option<String>,
        #[arg(long, default_value_t = 25)]
        limit: u32,
        #[arg(long)]
        json: bool,
    },
    /// Queue a pull_safe, rescan, self_update, or read_plan_file job for a target machine
    Trigger {
        #[arg(long)]
        machine: String,
        #[arg(long)]
        action: String,
        #[arg(long = "repo-key")]
        repo_keys: Vec<String>,
        #[arg(long)]
        rel_path: Option<String>,
        #[arg(long)]
        source_worktree: Option<String>,
        #[arg(long)]
        fetch: bool,
        #[arg(long)]
        check_only: bool,
        #[arg(long)]
        ttl_minutes: Option<u32>,
        #[arg(long)]
        json: bool,
    },
    /// Cancel a pending remote job before it is claimed
    Cancel {
        job_id: String,
        #[arg(long)]
        json: bool,
    },
}

#[derive(Args)]
pub struct PinsArgs {
    #[command(subcommand)]
    pub action: PinsAction,
}

#[derive(Subcommand)]
pub enum PinsAction {
    /// List all synced pinned repositories
    List {
        #[arg(long)]
        json: bool,
    },
    /// Pin one or more repositories by repo_key
    Add {
        #[arg(required = true)]
        repo_keys: Vec<String>,
        #[arg(long)]
        json: bool,
    },
    /// Unpin one or more repositories by repo_key
    Remove {
        #[arg(required = true)]
        repo_keys: Vec<String>,
        #[arg(long)]
        json: bool,
    },
}

#[derive(Args)]
pub struct ReviewPullArgs {
    /// Review a single repository path instead of configured scan roots
    #[arg(long, value_name = "PATH")]
    pub repo: Option<PathBuf>,
    /// Override scan roots for this review
    #[arg(long = "root", value_name = "PATH")]
    pub roots: Vec<PathBuf>,
    /// Run git fetch --quiet before checking (off by default)
    #[arg(long)]
    pub fetch: bool,
    /// Output JSON instead of a human-readable summary
    #[arg(long)]
    pub json: bool,
    /// Only include repositories currently behind their remote tracking branch
    #[arg(long)]
    pub only_behind: bool,
    /// Omit commit subjects from output
    #[arg(long)]
    pub redact_subjects: bool,
    /// Pass -c safe.directory=* to git (off by default)
    #[arg(long)]
    pub safe_directory: bool,
}

#[derive(Args)]
pub struct PullSafeArgs {
    /// Override scan roots for this run
    #[arg(long = "root", value_name = "PATH")]
    pub roots: Vec<PathBuf>,
    /// Run git fetch --quiet before classifying (off by default)
    #[arg(long)]
    pub fetch: bool,
    /// Execute strict --ff-only on eligible clean repositories (dry-run by default)
    #[arg(long)]
    pub apply: bool,
    /// Output JSON instead of a human-readable summary
    #[arg(long)]
    pub json: bool,
    /// Pass -c safe.directory=* to git (off by default)
    #[arg(long)]
    pub safe_directory: bool,
}

#[derive(Args)]
pub struct HandoffArgs {
    /// Repository path to inspect and format into an AI handoff template
    #[arg(long, value_name = "PATH")]
    pub repo: PathBuf,
    /// Relative folder inside the repo for saving/referencing handoff notes (default: tasks/handoffs)
    #[arg(long, value_name = "REL_PATH")]
    pub handoff_dir: Option<String>,
    /// Create the designated folder if missing and write the handoff markdown file
    #[arg(long)]
    pub write: bool,
    /// Run git fetch --quiet before probing (off by default)
    #[arg(long)]
    pub fetch: bool,
    /// Omit commit and stash subjects from the handoff output
    #[arg(long)]
    pub redact_subjects: bool,
    /// Output JSON containing metadata and markdown instead of raw markdown
    #[arg(long)]
    pub json: bool,
    /// Pass -c safe.directory=* to git (off by default)
    #[arg(long)]
    pub safe_directory: bool,
}

#[derive(Args)]
pub struct PlansArgs {
    /// Scan a single repository path instead of configured scan roots
    #[arg(long, value_name = "PATH")]
    pub repo: Option<PathBuf>,
    /// Override scan roots for this run
    #[arg(long = "root", value_name = "PATH")]
    pub roots: Vec<PathBuf>,
    /// Show only plans with open `- [ ]` tasks
    #[arg(long)]
    pub open_only: bool,
    /// Show only uncommitted plans
    #[arg(long)]
    pub uncommitted_only: bool,
    /// Include tasks/handoffs/ resolution records
    #[arg(long)]
    pub include_handoffs: bool,
    /// Output JSON instead of a human-readable table
    #[arg(long)]
    pub json: bool,
    /// Pass -c safe.directory=* to git (off by default)
    #[arg(long)]
    pub safe_directory: bool,
}

#[derive(Args)]
pub struct CleanupArgs {
    #[command(subcommand)]
    pub action: CleanupAction,
}

#[derive(Subcommand)]
pub enum CleanupAction {
    /// Preview a git stash stat and diff read-only
    InspectStash {
        #[arg(long, value_name = "PATH")]
        repo: PathBuf,
        #[arg(value_name = "STASH_REF")]
        stash_ref: String,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        safe_directory: bool,
    },
    /// Drop a git stash after verifying its live commit SHA (dry-run unless --apply)
    DropStash {
        #[arg(long, value_name = "PATH")]
        repo: PathBuf,
        #[arg(value_name = "STASH_REF")]
        stash_ref: String,
        #[arg(long, value_name = "SHA")]
        sha: String,
        #[arg(long)]
        apply: bool,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        safe_directory: bool,
    },
    /// Remove clean merged or prunable secondary worktrees (dry-run unless --apply)
    Worktrees {
        #[arg(long, value_name = "PATH")]
        repo: PathBuf,
        #[arg(long)]
        agent_only: bool,
        #[arg(long)]
        delete_branches: bool,
        #[arg(long)]
        apply: bool,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        safe_directory: bool,
    },
    /// Delete a verified merged local branch using git branch -d (dry-run unless --apply)
    DeleteBranch {
        #[arg(long, value_name = "PATH")]
        repo: PathBuf,
        #[arg(value_name = "BRANCH")]
        branch: String,
        #[arg(long)]
        apply: bool,
        #[arg(long)]
        json: bool,
        #[arg(long)]
        safe_directory: bool,
    },
}

#[tokio::main]
async fn main() -> ExitCode {
    let cli = Cli::parse();
    let code = match cli.command {
        Commands::Scan(args) => commands::run_scan_cmd(args).await,
        Commands::Outbox(args) => commands::run_outbox_cmd(args).await,
        Commands::Config(args) => commands::run_config_cmd(args),
        Commands::Token(args) => commands::run_token_cmd(args),
        Commands::Pair(args) => admin_commands::run_pair_cmd(args).await,
        Commands::Machines(args) => admin_commands::run_machines_cmd(args).await,
        Commands::Agent(args) => agent_commands::run_agent_cmd(args).await,
        Commands::Jobs(args) => agent_commands::run_jobs_cmd(args).await,
        Commands::Pins(args) => pins_commands::run_pins_cmd(args).await,
        Commands::ReviewPull(args) => admin_commands::run_review_pull_cmd(args).await,
        Commands::PullSafe(args) => pull_commands::run_pull_safe_cmd(args).await,
        Commands::Handoff(args) => pull_commands::run_handoff_cmd(args).await,
        Commands::Plans(args) => cleanup_commands::run_plans_cmd(args).await,
        Commands::Cleanup(args) => cleanup_commands::run_cleanup_cmd(args).await,
        Commands::T3(args) => t3_commands::run_t3_cmd(args).await,
        Commands::Prep(args) => prep_commands::run_prep_cmd(args).await,
        Commands::Schema => match serde_json::to_string_pretty(&snapshot_json_schema()) {
            Ok(json) => {
                println!("{json}");
                0
            }
            Err(e) => {
                eprintln!("failed to serialize schema: {e}");
                1
            }
        },
    };
    ExitCode::from(code)
}
