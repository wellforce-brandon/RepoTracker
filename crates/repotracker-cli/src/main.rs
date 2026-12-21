use std::process::ExitCode;

#[tokio::main]
async fn main() -> ExitCode {
    repotracker_cli::run().await
}
