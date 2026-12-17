use tokio::process::Command;

pub fn hidden_command(program: &str) -> Command {
    repotracker_core::process::hidden_command(program)
}
