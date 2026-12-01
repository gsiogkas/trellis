use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use crate::error::{Error, Result};
use crate::gitcmd::{Git, check_rev};
use crate::model::{RebaseCommit, RebaseState, RebaseStep};

const ACTIONS: &[&str] = &["pick", "reword", "edit", "squash", "fixup", "drop"];

pub fn commits(repo: &str, onto: &str) -> Result<Vec<RebaseCommit>> {
    let git = Git::open(repo)?;
    let base = git.verify_commit(onto)?;
    let range = format!("{base}..HEAD");
    let out = git.run(&[
        "log",
        "--reverse",
        "--format=%H%x09%h%x09%s",
        "--no-color",
        &range,
    ])?;
    let mut rows = Vec::new();
    for line in out.stdout.lines() {
        let mut parts = line.splitn(3, '\t');
        let hash = parts.next().unwrap_or("").trim();
        let short = parts.next().unwrap_or("").trim();
        let subject = parts.next().unwrap_or("").trim();
        if hash.is_empty() {
            continue;
        }
        rows.push(RebaseCommit {
            hash: hash.to_string(),
            short: short.to_string(),
            subject: subject.to_string(),
        });
    }
    Ok(rows)
}

pub fn state(repo: &str) -> Result<RebaseState> {
    let git = Git::open(repo)?;
    let root = git.path();
    let merge = root.join(".git").join("rebase-merge");
    let apply = root.join(".git").join("rebase-apply");
    let in_progress = merge.is_dir() || apply.is_dir();
    let head_name = if merge.join("head-name").is_file() {
        fs::read_to_string(merge.join("head-name"))
            .ok()
            .map(|text| text.trim().to_string())
            .filter(|text| !text.is_empty())
    } else {
        None
    };
    Ok(RebaseState {
        in_progress,
        head_name,
    })
}

pub fn start(repo: &str, onto: &str, steps: &[RebaseStep]) -> Result<String> {
    if steps.is_empty() {
        return Err(Error::msg("add at least one commit to the rebase plan"));
    }
    let git = Git::open(repo)?;
    if state(repo)?.in_progress {
        return Err(Error::msg(
            "a rebase is already in progress; continue, skip, or abort it first",
        ));
    }
    let base = git.verify_commit(onto)?;
    let todo = build_todo(steps)?;
    let work = temp_dir()?;
    let todo_path = work.join("todo");
    let editor_path = work.join(if cfg!(windows) {
        "editor.cmd"
    } else {
        "editor.sh"
    });
    fs::write(&todo_path, todo)?;
    write_sequence_editor(&editor_path, &todo_path)?;

    let mut cmd = crate::gitcmd::command("git");
    cmd.arg("--no-pager")
        .arg("-C")
        .arg(git.path())
        .args(["rebase", "-i", "--no-autosquash", "--", &base])
        .env("GIT_SEQUENCE_EDITOR", &editor_path)
        .env("GIT_EDITOR", "true")
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_REFLOG_ACTION", "rebase");
    let out = run_command(cmd, Duration::from_secs(120))?;
    let _ = fs::remove_dir_all(&work);
    if out.code == 0 {
        return Ok(if out.stdout.trim().is_empty() && out.stderr.trim().is_empty() {
            "rebase finished".into()
        } else {
            combined(&out)
        });
    }
    if state(repo)?.in_progress {
        return Ok(format!(
            "rebase paused — resolve conflicts, then Continue or Abort.\n{}",
            combined(&out)
        ));
    }
    Err(Error::msg(combined(&out)))
}

pub fn cont(repo: &str) -> Result<String> {
    run_control(repo, &["rebase", "--continue"])
}

pub fn abort(repo: &str) -> Result<String> {
    run_control(repo, &["rebase", "--abort"])
}

pub fn skip(repo: &str) -> Result<String> {
    run_control(repo, &["rebase", "--skip"])
}

fn run_control(repo: &str, args: &[&str]) -> Result<String> {
    let git = Git::open(repo)?;
    if !state(repo)?.in_progress {
        return Err(Error::msg("no rebase is in progress"));
    }
    let mut cmd = crate::gitcmd::command("git");
    cmd.arg("--no-pager")
        .arg("-C")
        .arg(git.path())
        .args(args)
        .env("GIT_EDITOR", "true")
        .env("GIT_TERMINAL_PROMPT", "0");
    let out = run_command(cmd, Duration::from_secs(120))?;
    if out.code == 0 {
        return Ok(combined(&out));
    }
    if state(repo)?.in_progress {
        return Ok(format!(
            "rebase still paused.\n{}",
            combined(&out)
        ));
    }
    Err(Error::msg(combined(&out)))
}

fn build_todo(steps: &[RebaseStep]) -> Result<String> {
    let mut lines = Vec::new();
    for step in steps {
        let action = step.action.trim().to_ascii_lowercase();
        if !ACTIONS.contains(&action.as_str()) {
            return Err(Error::msg(format!("unsupported rebase action: {action}")));
        }
        check_rev(&step.hash)?;
        if action == "drop" {
            // omit from todo (same as drop)
            continue;
        }
        let short = if step.hash.len() >= 7 {
            &step.hash[..7]
        } else {
            step.hash.as_str()
        };
        let subject = step.subject.replace('\n', " ").trim().to_string();
        lines.push(format!("{action} {short} {subject}"));
    }
    if lines.is_empty() {
        return Err(Error::msg("the plan drops every commit; nothing to rebase"));
    }
    lines.push(String::new());
    Ok(lines.join("\n"))
}

fn write_sequence_editor(editor: &Path, todo: &Path) -> Result<()> {
    if cfg!(windows) {
        let body = format!(
            "@echo off\r\ncopy /Y \"{}\" \"%~1\" >NUL\r\n",
            todo.display()
        );
        fs::write(editor, body)?;
    } else {
        let body = format!("#!/bin/sh\ncp '{}' \"$1\"\n", todo.display());
        fs::write(editor, body)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mut perms = fs::metadata(editor)?.permissions();
            perms.set_mode(0o755);
            fs::set_permissions(editor, perms)?;
        }
    }
    Ok(())
}

fn temp_dir() -> Result<PathBuf> {
    let dir = std::env::temp_dir().join(format!(
        "trellis-rebase-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    ));
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

struct CmdOut {
    code: i32,
    stdout: String,
    stderr: String,
}

fn run_command(mut cmd: Command, timeout: Duration) -> Result<CmdOut> {
    use std::io::Read;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::thread;
    use std::time::Instant;

    cmd.stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    let mut child = cmd.spawn().map_err(|err| {
        if err.kind() == std::io::ErrorKind::NotFound {
            Error::msg("Git is not installed or not on PATH")
        } else {
            err.into()
        }
    })?;
    let truncated = Arc::new(AtomicBool::new(false));
    let out_flag = Arc::clone(&truncated);
    let err_flag = Arc::clone(&truncated);
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let stdout_handle = thread::spawn(move || match stdout {
        Some(mut pipe) => {
            let mut buf = Vec::new();
            let _ = pipe.read_to_end(&mut buf);
            if buf.len() > 1_000_000 {
                out_flag.store(true, Ordering::Relaxed);
                buf.truncate(1_000_000);
            }
            buf
        }
        None => Vec::new(),
    });
    let stderr_handle = thread::spawn(move || match stderr {
        Some(mut pipe) => {
            let mut buf = Vec::new();
            let _ = pipe.read_to_end(&mut buf);
            if buf.len() > 512_000 {
                err_flag.store(true, Ordering::Relaxed);
                buf.truncate(512_000);
            }
            buf
        }
        None => Vec::new(),
    });
    let started = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if started.elapsed() > timeout => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(Error::msg(format!(
                    "git rebase timed out after {}s",
                    timeout.as_secs()
                )));
            }
            Ok(None) => thread::sleep(Duration::from_millis(20)),
            Err(err) => return Err(err.into()),
        }
    };
    let _ = truncated;
    Ok(CmdOut {
        code: status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&stdout_handle.join().unwrap_or_default()).into_owned(),
        stderr: String::from_utf8_lossy(&stderr_handle.join().unwrap_or_default()).into_owned(),
    })
}

fn combined(out: &CmdOut) -> String {
    let stderr = out.stderr.trim();
    let stdout = out.stdout.trim();
    match (stdout.is_empty(), stderr.is_empty()) {
        (true, true) => "done".into(),
        (false, true) => stdout.into(),
        (true, false) => stderr.into(),
        (false, false) => format!("{stdout}\n{stderr}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;
    use crate::write;

    #[test]
    fn plans_and_squashes_commits() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let root = repo.root();
        let first = crate::read::log_commits(&root, 1, false, "").unwrap()[0]
            .hash
            .clone();
        std::fs::write(repo.path.join("a.txt"), "one\ntwo\n").unwrap();
        repo.commit_all("second");
        std::fs::write(repo.path.join("a.txt"), "one\ntwo\nthree\n").unwrap();
        repo.commit_all("third");

        let plan = commits(&root, &first).unwrap();
        assert_eq!(plan.len(), 2);

        // fixup avoids an editor prompt (squash would open GIT_EDITOR for a message)
        let steps = vec![
            RebaseStep {
                hash: plan[0].hash.clone(),
                action: "pick".into(),
                subject: plan[0].subject.clone(),
            },
            RebaseStep {
                hash: plan[1].hash.clone(),
                action: "fixup".into(),
                subject: plan[1].subject.clone(),
            },
        ];
        let msg = start(&root, &first, &steps).unwrap();
        assert!(
            !state(&root).unwrap().in_progress,
            "unexpected: {msg}"
        );
        let log = crate::read::log_commits(&root, 10, false, "").unwrap();
        assert_eq!(log.len(), 2);
        assert_eq!(log[0].subject, "second");
        let _ = write::undo_last_commit;
    }

    #[test]
    fn build_todo_skips_drops() {
        let todo = build_todo(&[
            RebaseStep {
                hash: "abc1234".into(),
                action: "pick".into(),
                subject: "a".into(),
            },
            RebaseStep {
                hash: "def5678".into(),
                action: "drop".into(),
                subject: "b".into(),
            },
        ])
        .unwrap();
        assert!(todo.contains("pick abc1234"));
        assert!(!todo.contains("def5678"));
    }
}
