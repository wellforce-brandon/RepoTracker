mod commands;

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

#[tokio::main]
async fn main() -> ExitCode {
    let cli = Cli::parse();
    let code = match cli.command {
        Commands::Scan(args) => commands::run_scan_cmd(args).await,
        Commands::Outbox(args) => commands::run_outbox_cmd(args).await,
        Commands::Config(args) => commands::run_config_cmd(args),
        Commands::Token(args) => commands::run_token_cmd(args),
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
