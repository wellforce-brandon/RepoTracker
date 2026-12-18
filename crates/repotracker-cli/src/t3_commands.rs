use clap::{Args, Subcommand};
use repotracker_core::t3_launcher::detect_t3_status;

#[derive(Args)]
pub struct T3Args {
    #[command(subcommand)]
    pub action: T3Action,
}

#[derive(Subcommand)]
pub enum T3Action {
    /// Detect whether T3 Code CLI is available on this machine
    Status {
        /// Output JSON instead of a human-readable line
        #[arg(long)]
        json: bool,
    },
}

pub async fn run_t3_cmd(args: T3Args) -> u8 {
    match args.action {
        T3Action::Status { json } => {
            let status = detect_t3_status().await;
            if json {
                match serde_json::to_string_pretty(&status) {
                    Ok(text) => println!("{text}"),
                    Err(e) => {
                        eprintln!("failed to serialize t3 status: {e}");
                        return 1;
                    }
                }
            } else if status.available {
                println!(
                    "t3 available ({}): {} [{}]",
                    status.source,
                    status.binary_path.as_deref().unwrap_or("unknown"),
                    status.version.as_deref().unwrap_or("version unknown")
                );
            } else {
                println!("t3 not found on this machine");
            }
            if status.available { 0 } else { 1 }
        }
    }
}
