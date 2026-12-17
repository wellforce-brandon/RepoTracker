use tokio::process::Command;

/// Builds a command for a console tool (git, gh) that won't pop a console window.
/// Release builds use the Windows GUI subsystem, so without CREATE_NO_WINDOW every
/// console child gets its own visible window that flashes and steals focus.
pub fn hidden_command(program: &str) -> Command {
    let mut command = Command::new(program);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    command
}
