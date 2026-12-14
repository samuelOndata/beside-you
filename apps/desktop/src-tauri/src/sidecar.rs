//! Starts the Python backend next to the app, unless one is already running.
//!
//! Where the backend comes from, first match wins:
//! 1. `BESIDE_YOU_BACKEND_CMD`: a full command line, for custom setups.
//! 2. A packaged `beside-you-backend` executable next to the app (built with PyInstaller).
//! 3. In development: `backend/.venv` in this repository, run as `python -m beside_you.main`.

use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::Duration;

pub const BACKEND_ADDR: &str = "127.0.0.1:8765";

pub fn backend_is_up() -> bool {
    let addr: SocketAddr = BACKEND_ADDR.parse().expect("valid address");
    TcpStream::connect_timeout(&addr, Duration::from_millis(300)).is_ok()
}

/// What to run, and from which folder.
#[derive(Debug, PartialEq)]
pub struct Launch {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub cwd: Option<PathBuf>,
}

pub fn find_backend(exe_dir: &Path, repo_backend: &Path, env_cmd: Option<String>) -> Option<Launch> {
    if let Some(cmd) = env_cmd.filter(|c| !c.trim().is_empty()) {
        let mut parts = cmd.split_whitespace().map(String::from);
        let program = PathBuf::from(parts.next()?);
        return Some(Launch { program, args: parts.collect(), cwd: None });
    }
    let exe_name = if cfg!(windows) { "beside-you-backend.exe" } else { "beside-you-backend" };
    let packaged = exe_dir.join(exe_name);
    if packaged.is_file() {
        return Some(Launch { program: packaged, args: vec![], cwd: None });
    }
    let python = if cfg!(windows) {
        repo_backend.join(".venv").join("Scripts").join("python.exe")
    } else {
        repo_backend.join(".venv").join("bin").join("python")
    };
    if python.is_file() {
        return Some(Launch {
            program: python,
            args: vec!["-m".into(), "beside_you.main".into()],
            cwd: Some(repo_backend.to_path_buf()),
        });
    }
    None
}

pub fn spawn(launch: &Launch) -> std::io::Result<Child> {
    let mut command = Command::new(&launch.program);
    command.args(&launch.args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    if let Some(cwd) = &launch.cwd {
        command.current_dir(cwd);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command.spawn()
}

/// The repository's backend folder, used in development builds.
pub fn repo_backend_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join("..").join("backend")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn env_command_wins() {
        let launch = find_backend(Path::new("nowhere"), Path::new("nowhere"), Some("py -m x".into())).unwrap();
        assert_eq!(launch.program, PathBuf::from("py"));
        assert_eq!(launch.args, vec!["-m", "x"]);
    }

    #[test]
    fn nothing_found_gives_none() {
        assert!(find_backend(Path::new("nowhere"), Path::new("nowhere"), None).is_none());
    }

    #[test]
    fn dev_venv_is_found_in_this_repo() {
        // The repo's backend/.venv exists on a dev machine that ran `pip install -e`.
        if let Some(launch) = find_backend(Path::new("nowhere"), &repo_backend_dir(), None) {
            assert!(launch.program.is_file());
            assert_eq!(launch.args, vec!["-m", "beside_you.main"]);
        }
    }
}
