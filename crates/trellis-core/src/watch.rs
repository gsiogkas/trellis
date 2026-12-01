//! Filesystem watch helpers for auto-refresh.
//!
//! Watches `.git` (refs/index/HEAD) so terminal commits/fetches wake the UI
//! immediately. Worktree-only edits are still caught when the wait times out
//! and the caller recomputes an in-process `watchStamp`.

use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher};

use crate::error::{Error, Result};

/// Block until `.git` changes or `timeout_ms` elapses (clamped to 1–30s).
pub fn wait_for_git_dir(repo: &str, timeout_ms: u64) -> Result<()> {
    let timeout = Duration::from_millis(timeout_ms.clamp(1_000, 30_000));
    let root = PathBuf::from(repo);
    let git_dir = resolve_git_dir(&root)?;

    let (tx, rx) = mpsc::channel::<()>();
    let mut watcher = RecommendedWatcher::new(
        move |res: std::result::Result<Event, notify::Error>| {
            if res.is_ok() {
                let _ = tx.send(());
            }
        },
        Config::default(),
    )
    .map_err(|err| Error::msg(format!("Could not start repository watcher: {err}")))?;

    watcher
        .watch(&git_dir, RecursiveMode::Recursive)
        .map_err(|err| Error::msg(format!("Could not watch {}:\n{err}", git_dir.display())))?;

    // Attaching a recursive watch can emit noisy attribute events; ignore them.
    std::thread::sleep(Duration::from_millis(50));
    while rx.try_recv().is_ok() {}

    let deadline = Instant::now() + timeout;
    let mut saw_event = false;
    loop {
        let now = Instant::now();
        if now >= deadline {
            break;
        }
        let wait = if saw_event {
            Duration::from_millis(100).min(deadline.saturating_duration_since(now))
        } else {
            deadline.saturating_duration_since(now)
        };
        match rx.recv_timeout(wait) {
            Ok(()) => {
                saw_event = true;
                // Debounce bursts (index.lock create/remove, packed-refs, etc.).
                while rx.try_recv().is_ok() {}
                std::thread::sleep(Duration::from_millis(100));
                while rx.try_recv().is_ok() {}
                break;
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if saw_event || Instant::now() >= deadline {
                    break;
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }
    // Keep watcher alive until here.
    drop(watcher);
    Ok(())
}

fn resolve_git_dir(workdir: &Path) -> Result<PathBuf> {
    let dot = workdir.join(".git");
    if dot.is_dir() {
        return Ok(dot);
    }
    if dot.is_file() {
        let text = std::fs::read_to_string(&dot).map_err(|err| {
            Error::msg(format!("Could not read gitfile at {}:\n{err}", dot.display()))
        })?;
        for line in text.lines() {
            let line = line.trim();
            let Some(rest) = line.strip_prefix("gitdir:") else {
                continue;
            };
            let path = PathBuf::from(rest.trim());
            return Ok(if path.is_absolute() {
                path
            } else {
                workdir.join(path)
            });
        }
        return Err(Error::msg(format!(
            "Could not parse gitdir from {}.",
            dot.display()
        )));
    }
    Err(Error::msg(format!(
        "This folder is not a Git repository:\n{}",
        workdir.display()
    )))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;
    use std::thread;
    use std::time::Duration;

    #[test]
    fn wait_returns_on_timeout() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let started = Instant::now();
        wait_for_git_dir(&repo.root(), 1_000).unwrap();
        let elapsed = started.elapsed();
        assert!(
            elapsed >= Duration::from_millis(900),
            "expected ~1s timeout, got {elapsed:?}"
        );
        assert!(
            elapsed < Duration::from_millis(3_000),
            "timeout waited too long: {elapsed:?}"
        );
    }

    #[test]
    fn wait_wakes_when_git_dir_changes() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let root = repo.root();
        let git_dir = resolve_git_dir(Path::new(&root)).unwrap();
        let marker = git_dir.join("TRELLIS_WATCH_TEST");
        let writer = thread::spawn({
            let marker = marker.clone();
            move || {
                thread::sleep(Duration::from_millis(200));
                std::fs::write(&marker, b"ping").unwrap();
            }
        });
        let started = Instant::now();
        wait_for_git_dir(&root, 5_000).unwrap();
        writer.join().unwrap();
        let _ = std::fs::remove_file(&marker);
        assert!(
            started.elapsed() < Duration::from_millis(2_500),
            "expected early wake on .git write"
        );
    }
}
