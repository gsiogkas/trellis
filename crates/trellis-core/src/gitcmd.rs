use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, Instant};

use crate::error::{Error, Result};

#[derive(Debug)]
pub(crate) struct GitOut {
    pub code: i32,
    pub stdout: String,
    pub stderr: String,
    pub truncated: bool,
}

#[derive(Debug)]
pub(crate) struct GitBytes {
    pub code: i32,
    pub stdout: Vec<u8>,
    pub stderr: String,
    pub truncated: bool,
}

pub(crate) struct Git {
    repo: PathBuf,
}

impl Git {
    pub(crate) fn open(path: &str) -> Result<Self> {
        if path.trim().is_empty() {
            return Err(Error::msg("Choose a repository folder."));
        }
        let start = PathBuf::from(path);
        if !start.exists() {
            return Err(Error::msg(format!("That path does not exist:\n{path}")));
        }
        if !start.is_dir() {
            return Err(Error::msg(format!("That path is not a folder:\n{path}")));
        }
        crate::engine::require_ready()?;
        if crate::engine::uses_libgit() {
            let top = crate::libgit_exec::discover_toplevel(&start)?;
            return Ok(Self { repo: top });
        }
        let out = exec_at(
            Some(&start),
            &["rev-parse", "--show-toplevel"],
            None,
            Duration::from_secs(15),
            &[0, 128],
            64 * 1024,
        )?;
        if out.code != 0 {
            return Err(Error::msg(format!(
                "This folder is not a Git repository:\n{path}"
            )));
        }
        let top = out.stdout.trim();
        if top.is_empty() {
            return Err(Error::msg(format!(
                "This folder is not a Git repository:\n{path}"
            )));
        }
        Ok(Self {
            repo: PathBuf::from(top),
        })
    }

    pub(crate) fn path(&self) -> &Path {
        &self.repo
    }

    pub(crate) fn path_string(&self) -> String {
        self.repo.display().to_string()
    }

    pub(crate) fn run(&self, args: &[&str]) -> Result<GitOut> {
        self.exec(args, None, Duration::from_secs(60), &[0], 4_000_000)
    }

    pub(crate) fn run_allow(
        &self,
        args: &[&str],
        allow: &[i32],
        max_output: usize,
    ) -> Result<GitOut> {
        self.exec(args, None, Duration::from_secs(60), allow, max_output)
    }

    pub(crate) fn run_net(&self, args: &[&str]) -> Result<GitOut> {
        self.exec(args, None, Duration::from_secs(180), &[0], 1_000_000)
    }

    pub(crate) fn run_input(&self, args: &[&str], input: &[u8]) -> Result<GitOut> {
        self.exec(
            args,
            Some(input.to_vec()),
            Duration::from_secs(90),
            &[0],
            1_000_000,
        )
    }

    pub(crate) fn run_bytes(
        &self,
        args: &[&str],
        allow: &[i32],
        max_output: usize,
    ) -> Result<GitBytes> {
        exec_bytes_at(
            Some(&self.repo),
            args,
            None,
            Duration::from_secs(60),
            allow,
            max_output,
        )
    }

    fn exec(
        &self,
        args: &[&str],
        input: Option<Vec<u8>>,
        timeout: Duration,
        allow: &[i32],
        max_output: usize,
    ) -> Result<GitOut> {
        let bytes = exec_bytes_at(Some(&self.repo), args, input, timeout, allow, max_output)?;
        Ok(GitOut {
            code: bytes.code,
            stdout: String::from_utf8_lossy(&bytes.stdout).to_string(),
            stderr: bytes.stderr,
            truncated: bytes.truncated,
        })
    }

    pub(crate) fn has_head(&self) -> Result<bool> {
        let out = self.run_allow(&["rev-parse", "--verify", "HEAD"], &[0, 128], 8_000)?;
        Ok(out.code == 0)
    }

    pub(crate) fn verify_commit(&self, rev: &str) -> Result<String> {
        check_rev(rev)?;
        let spec = format!("{rev}^{{commit}}");
        let out = self.run(&["rev-parse", "--verify", "--end-of-options", &spec])?;
        let hash = out.stdout.trim();
        if hash.is_empty() {
            return Err(Error::msg("revision did not resolve to a commit"));
        }
        Ok(hash.to_string())
    }

    pub(crate) fn verify_rev(&self, rev: &str) -> Result<String> {
        check_rev(rev)?;
        let out = self.run(&["rev-parse", "--verify", "--end-of-options", rev])?;
        Ok(out.stdout.trim().to_string())
    }
}

pub(crate) fn exec_global(args: &[&str], timeout: Duration) -> Result<GitOut> {
    exec_at(None, args, None, timeout, &[0], 1_000_000)
}

pub(crate) fn combined(out: &GitOut) -> String {
    let stderr = out.stderr.trim();
    let stdout = out.stdout.trim();
    let text = match (stdout.is_empty(), stderr.is_empty()) {
        (true, true) => "done".to_string(),
        (false, true) => stdout.to_string(),
        (true, false) => stderr.to_string(),
        (false, false) => format!("{stdout}\n{stderr}"),
    };
    if text.chars().count() > 4000 {
        let mut cut = text.chars().take(4000).collect::<String>();
        cut.push_str("\n…");
        cut
    } else {
        text
    }
}

pub(crate) fn check_rel_path(path: &str) -> Result<()> {
    if path.is_empty() || path.len() > 4096 || path.contains('\0') || path.starts_with('-') {
        return Err(Error::msg(format!("invalid path: {path}")));
    }
    let parsed = Path::new(path);
    if parsed.is_absolute()
        || parsed
            .components()
            .any(|c| matches!(c, Component::ParentDir))
    {
        return Err(Error::msg(format!(
            "path must stay inside the repository: {path}"
        )));
    }
    Ok(())
}

pub(crate) fn check_ref_name(name: &str) -> Result<()> {
    if name.is_empty()
        || name.len() > 200
        || name.starts_with('-')
        || name.ends_with('/')
        || name.ends_with('.')
        || name.contains("..")
        || name.contains("@{")
    {
        return Err(Error::msg(format!("invalid name: {name}")));
    }
    if !name
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '_' | '.' | '-' | '+'))
    {
        return Err(Error::msg(format!("invalid name: {name}")));
    }
    Ok(())
}

pub(crate) fn check_fs_path(path: &str) -> Result<()> {
    if path.trim().is_empty() || path.contains('\0') || path.starts_with('-') {
        return Err(Error::msg("invalid filesystem path"));
    }
    if Path::new(path)
        .components()
        .any(|c| matches!(c, Component::ParentDir))
    {
        return Err(Error::msg("paths cannot contain .."));
    }
    Ok(())
}

pub(crate) fn check_rev(rev: &str) -> Result<()> {
    if rev.is_empty()
        || rev.len() > 200
        || rev.starts_with('-')
        || rev.contains([' ', '\n', '\0', '\t'])
    {
        return Err(Error::msg("invalid revision"));
    }
    Ok(())
}

fn exec_at(
    repo: Option<&Path>,
    args: &[&str],
    input: Option<Vec<u8>>,
    timeout: Duration,
    allow: &[i32],
    max_output: usize,
) -> Result<GitOut> {
    let bytes = exec_bytes_at(repo, args, input, timeout, allow, max_output)?;
    Ok(GitOut {
        code: bytes.code,
        stdout: String::from_utf8_lossy(&bytes.stdout).to_string(),
        stderr: bytes.stderr,
        truncated: bytes.truncated,
    })
}

fn exec_bytes_at(
    repo: Option<&Path>,
    args: &[&str],
    input: Option<Vec<u8>>,
    timeout: Duration,
    allow: &[i32],
    max_output: usize,
) -> Result<GitBytes> {
    if crate::engine::uses_libgit() {
        return crate::libgit_exec::exec(repo, args, input, allow, max_output);
    }
    let mut cmd = Command::new("git");
    cmd.arg("--no-pager");
    if let Some(repo) = repo {
        cmd.arg("-C").arg(repo);
    }
    cmd.args(args);
    cmd.env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_EDITOR", "true")
        .env("GIT_SEQUENCE_EDITOR", "true")
        .env("GCM_INTERACTIVE", "Never")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = match cmd.spawn() {
        Ok(child) => child,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            return Err(Error::msg(
                "Git is not installed or not on PATH. Choose Install Git or Use libgit in Trellis.",
            ));
        }
        Err(err) => return Err(err.into()),
    };

    if let Some(data) = input {
        if let Some(mut stdin) = child.stdin.take() {
            thread::spawn(move || {
                let _ = stdin.write_all(&data);
            });
        }
    } else {
        drop(child.stdin.take());
    }

    let truncated = Arc::new(AtomicBool::new(false));
    let stdout_flag = Arc::clone(&truncated);
    let stderr_flag = Arc::clone(&truncated);
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let stdout_handle = thread::spawn(move || match stdout {
        Some(pipe) => read_capped(pipe, max_output, &stdout_flag),
        None => Vec::new(),
    });
    let stderr_handle = thread::spawn(move || match stderr {
        Some(pipe) => read_capped(pipe, 512 * 1024, &stderr_flag),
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
            Ok(None) if started.elapsed() > timeout => {
                let _ = child.kill();
                let _ = child.wait();
                let command = args.first().copied().unwrap_or("git");
                return Err(Error::msg(format!(
                    "git {command} timed out after {}s",
                    timeout.as_secs()
                )));
            }
            Ok(None) => thread::sleep(Duration::from_millis(15)),
            Err(err) => return Err(err.into()),
        }
    };

    let stdout_bytes = stdout_handle.join().unwrap_or_default();
    let stderr_bytes = stderr_handle.join().unwrap_or_default();
    let out = GitBytes {
        code: status.and_then(|s| s.code()).unwrap_or(0),
        stdout: stdout_bytes,
        stderr: String::from_utf8_lossy(&stderr_bytes).to_string(),
        truncated: truncated.load(Ordering::Relaxed),
    };
    if out.truncated && !out.stdout.is_empty() {
        return Ok(out);
    }
    if allow.contains(&out.code) {
        return Ok(out);
    }
    let detail = if out.stderr.trim().is_empty() {
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    } else {
        out.stderr.trim().to_string()
    };
    let detail = if detail.chars().count() > 2000 {
        detail.chars().take(2000).collect::<String>()
    } else {
        detail
    };
    Err(Error::msg(if detail.is_empty() {
        format!("git exited with status {}", out.code)
    } else {
        detail
    }))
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
