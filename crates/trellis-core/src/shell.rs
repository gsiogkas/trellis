use std::io::Read;
use std::process::Stdio;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, Instant};

use crate::error::{Error, Result};
use crate::gitcmd::Git;
use crate::model::ShellResult;

const MAX_OUTPUT: usize = 1_000_000;
const TIMEOUT: Duration = Duration::from_secs(60);

pub fn run_in_repo(repo: &str, command: &str) -> Result<ShellResult> {
    let command = command.trim();
    if command.is_empty() {
        return Err(Error::msg("enter a command"));
    }
    if command.len() > 8_000 {
        return Err(Error::msg("command is too long"));
    }
    if command.contains('\0') {
        return Err(Error::msg("invalid command"));
    }

    let git = Git::open(repo)?;
    let cwd = git.path().to_path_buf();

    let mut cmd = if cfg!(windows) {
        let mut c = crate::gitcmd::command("cmd");
        c.arg("/C").arg(command);
        c
    } else {
        let mut c = crate::gitcmd::command("sh");
        c.arg("-c").arg(command);
        c
    };
    cmd.current_dir(&cwd)
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = match cmd.spawn() {
        Ok(child) => child,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            return Err(Error::msg("shell is not available on PATH"));
        }
        Err(err) => return Err(err.into()),
    };

    let truncated = Arc::new(AtomicBool::new(false));
    let out_flag = Arc::clone(&truncated);
    let err_flag = Arc::clone(&truncated);
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let stdout_handle = thread::spawn(move || match stdout {
        Some(pipe) => read_capped(pipe, MAX_OUTPUT, &out_flag),
        None => Vec::new(),
    });
    let stderr_handle = thread::spawn(move || match stderr {
        Some(pipe) => read_capped(pipe, MAX_OUTPUT / 2, &err_flag),
        None => Vec::new(),
    });

    let started = Instant::now();
    let status = loop {
        if truncated.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            break None;
        }
        match child.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) if started.elapsed() > TIMEOUT => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(Error::msg(format!(
                    "command timed out after {}s",
                    TIMEOUT.as_secs()
                )));
            }
            Ok(None) => thread::sleep(Duration::from_millis(20)),
            Err(err) => return Err(err.into()),
        }
    };

    let stdout = String::from_utf8_lossy(&stdout_handle.join().unwrap_or_default()).into_owned();
    let stderr = String::from_utf8_lossy(&stderr_handle.join().unwrap_or_default()).into_owned();
    Ok(ShellResult {
        code: status.and_then(|s| s.code()).unwrap_or(-1),
        stdout,
        stderr,
        truncated: truncated.load(Ordering::Relaxed),
        cwd: cwd.display().to_string(),
    })
}

/// Open a folder/file with the OS default handler (`xdg-open` / `open` / `explorer`).
pub fn open_path(path: &str) -> Result<String> {
    let path = path.trim();
    if path.is_empty() {
        return Err(Error::msg("path is required"));
    }
    let mut cmd = if cfg!(target_os = "macos") {
        let mut c = crate::gitcmd::command("open");
        c.arg(path);
        c
    } else if cfg!(windows) {
        let mut c = crate::gitcmd::command("explorer");
        c.arg(path);
        c
    } else {
        let mut c = crate::gitcmd::command("xdg-open");
        c.arg(path);
        c
    };
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    match cmd.spawn() {
        Ok(_) => Ok("opened".into()),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Err(Error::msg(
            "no system opener found (xdg-open / open / explorer)",
        )),
        Err(err) => Err(err.into()),
    }
}

/// VS Code's launchers are `code.cmd` / `code-insiders.cmd` on Windows, which
/// `Command::new("code")` does not find (it only tries `.exe`).
fn editor_launcher(name: &'static str) -> String {
    if cfg!(windows) {
        format!("{name}.cmd")
    } else {
        name.to_string()
    }
}

/// Run an external tool against a path (`code`, `code-insiders`, terminal, etc.).
pub fn open_with(tool: &str, path: &str) -> Result<String> {
    let tool = tool.trim();
    let path = path.trim();
    if tool.is_empty() || path.is_empty() {
        return Err(Error::msg("tool and path are required"));
    }
    let mut cmd = match tool {
        "folder" => return open_path(path),
        "code" | "vscode" => {
            let mut c = crate::gitcmd::command(editor_launcher("code"));
            c.arg(path);
            c
        }
        "code-insiders" => {
            let mut c = crate::gitcmd::command(editor_launcher("code-insiders"));
            c.arg(path);
            c
        }
        "terminal" => {
            if cfg!(target_os = "macos") {
                let mut c = crate::gitcmd::command("open");
                c.args(["-a", "Terminal", path]);
                c
            } else if cfg!(windows) {
                // The folder goes in as the working directory, never through
                // cmd's parser (a path containing `&` would run a command).
                // The empty "" is `start`'s window title.
                let mut c = crate::gitcmd::command("cmd");
                c.args(["/C", "start", "", "cmd"]).current_dir(path);
                c
            } else {
                // Prefer common Linux terminals; fall back to xdg-open on the folder.
                for candidate in [
                    "kitty",
                    "alacritty",
                    "wezterm",
                    "gnome-terminal",
                    "konsole",
                    "xfce4-terminal",
                    "xterm",
                ] {
                    let mut c = crate::gitcmd::command(candidate);
                    // Each terminal's own flag; xterm has none and relies on
                    // the working directory set below.
                    match candidate {
                        "gnome-terminal" | "xfce4-terminal" | "kitty" | "alacritty" => {
                            c.arg("--working-directory").arg(path);
                        }
                        "konsole" => {
                            c.arg("--workdir").arg(path);
                        }
                        "wezterm" => {
                            c.args(["start", "--cwd"]).arg(path);
                        }
                        _ => {}
                    }
                    c.current_dir(path);
                    c.stdin(Stdio::null())
                        .stdout(Stdio::null())
                        .stderr(Stdio::null());
                    if c.spawn().is_ok() {
                        return Ok(format!("opened with {candidate}"));
                    }
                }
                return open_path(path);
            }
        }
        other => {
            let mut c = crate::gitcmd::command(other);
            c.arg(path);
            c
        }
    };
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    match cmd.spawn() {
        Ok(_) => Ok(format!("opened with {tool}")),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Err(Error::msg(format!(
            "{tool} is not installed or not on PATH"
        ))),
        Err(err) => Err(err.into()),
    }
}

fn read_capped<R: Read>(mut reader: R, cap: usize, flag: &AtomicBool) -> Vec<u8> {
    let mut buf = Vec::new();
    let mut tmp = [0u8; 16 * 1024];
    loop {
        match reader.read(&mut tmp) {
            Ok(0) => break,
            Ok(n) => {
                if buf.len() >= cap {
                    flag.store(true, Ordering::Relaxed);
                    break;
                }
                let room = cap - buf.len();
                if n > room {
                    buf.extend_from_slice(&tmp[..room]);
                    flag.store(true, Ordering::Relaxed);
                    break;
                }
                buf.extend_from_slice(&tmp[..n]);
            }
            Err(err) if err.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => break,
        }
    }
    buf
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;

    #[test]
    fn runs_a_simple_command_in_the_repo() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "hello\n").unwrap();
        repo.commit_all("seed");
        let out = run_in_repo(&repo.root(), "printf hi").unwrap();
        assert_eq!(out.code, 0);
        assert!(out.stdout.contains("hi"));
    }
}
