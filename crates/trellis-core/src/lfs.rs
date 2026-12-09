use std::time::Duration;

use serde::Deserialize;

use crate::error::{Error, Result};
use crate::gitcmd::{Git, check_rel_path, combined, exec_global};
use crate::model::{LfsFile, LfsLock, LfsPattern, LfsStatus};

pub fn status(repo: &str) -> Result<LfsStatus> {
    let version = match exec_global(&["lfs", "version"], Duration::from_secs(15)) {
        Ok(out) => {
            let line = out.stdout.lines().next().unwrap_or("").trim();
            if line.is_empty() {
                None
            } else {
                Some(line.to_string())
            }
        }
        Err(err) => {
            let message = err.message.to_ascii_lowercase();
            if message.contains("not installed")
                || message.contains("not on path")
                || message.contains("is not a git command")
                || message.contains("git: 'lfs' is not a git command")
            {
                return Ok(empty_status(false));
            }
            // Older Git prints the "not a git command" on stderr with exit 1
            if message.contains("lfs") && message.contains("not a git command") {
                return Ok(empty_status(false));
            }
            return Ok(empty_status(false));
        }
    };

    let Some(version) = version else {
        return Ok(empty_status(false));
    };

    let git = Git::open(repo)?;
    let out = git.run_allow(&["lfs", "ls-files", "-l"], &[0], 2_000_000)?;
    let mut files = Vec::new();
    for line in out.stdout.lines() {
        if let Some(file) = parse_ls_line(line) {
            files.push(file);
        }
    }

    let patterns = list_patterns(&git).unwrap_or_default();
    let locks = list_locks(&git).unwrap_or_default();

    Ok(LfsStatus {
        installed: true,
        version: Some(version),
        files,
        patterns,
        locks,
    })
}

pub fn pull(repo: &str) -> Result<String> {
    ensure_installed()?;
    let out = Git::open(repo)?.run_net(&["lfs", "pull"])?;
    Ok(combined(&out))
}

pub fn push(repo: &str) -> Result<String> {
    ensure_installed()?;
    let out = Git::open(repo)?.run_net(&["lfs", "push", "--all"])?;
    Ok(combined(&out))
}

pub fn track(repo: &str, pattern: &str, lockable: bool) -> Result<String> {
    ensure_installed()?;
    let pattern = sanitize_pattern(pattern)?;
    let git = Git::open(repo)?;
    let mut args = vec!["lfs", "track"];
    if lockable {
        args.push("--lockable");
    }
    args.push(&pattern);
    let out = git.run(&args)?;
    Ok(combined(&out))
}

pub fn untrack(repo: &str, pattern: &str) -> Result<String> {
    ensure_installed()?;
    let pattern = sanitize_pattern(pattern)?;
    let out = Git::open(repo)?.run(&["lfs", "untrack", &pattern])?;
    Ok(combined(&out))
}

pub fn lock(repo: &str, path: &str) -> Result<String> {
    ensure_installed()?;
    let path = sanitize_lock_path(path)?;
    let out = Git::open(repo)?.run_net(&["lfs", "lock", &path])?;
    Ok(combined(&out))
}

pub fn unlock(repo: &str, path: &str, force: bool) -> Result<String> {
    ensure_installed()?;
    let path = sanitize_lock_path(path)?;
    let git = Git::open(repo)?;
    let out = if force {
        git.run_net(&["lfs", "unlock", "--force", &path])?
    } else {
        git.run_net(&["lfs", "unlock", &path])?
    };
    Ok(combined(&out))
}

fn empty_status(installed: bool) -> LfsStatus {
    LfsStatus {
        installed,
        version: None,
        files: Vec::new(),
        patterns: Vec::new(),
        locks: Vec::new(),
    }
}

fn list_patterns(git: &Git) -> Result<Vec<LfsPattern>> {
    let out = git.run_allow(&["lfs", "track", "--json"], &[0, 1], 1_000_000)?;
    if out.code != 0 || out.stdout.trim().is_empty() {
        return Ok(parse_track_text(&out.stdout));
    }
    #[derive(Deserialize)]
    struct PatternJson {
        pattern: String,
        #[serde(default)]
        source: String,
        #[serde(default)]
        tracked: bool,
        #[serde(default)]
        lockable: bool,
    }
    #[derive(Deserialize)]
    struct Wrap {
        patterns: Vec<PatternJson>,
    }
    match serde_json::from_str::<Wrap>(out.stdout.trim()) {
        Ok(wrap) => Ok(wrap
            .patterns
            .into_iter()
            .map(|row| LfsPattern {
                pattern: row.pattern,
                source: row.source,
                tracked: row.tracked,
                lockable: row.lockable,
            })
            .collect()),
        Err(_) => Ok(parse_track_text(&out.stdout)),
    }
}

fn parse_track_text(text: &str) -> Vec<LfsPattern> {
    let mut patterns = Vec::new();
    let mut tracked_section = true;
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_ascii_lowercase();
        if lower.contains("listing tracked") {
            tracked_section = true;
            continue;
        }
        if lower.contains("listing excluded") {
            tracked_section = false;
            continue;
        }
        if !trimmed.starts_with('*')
            && !trimmed.contains('/')
            && !trimmed.contains('.')
            && !trimmed.contains('[')
        {
            continue;
        }
        let lockable = lower.contains("[lockable]");
        let body = trimmed.replace("[lockable]", "").replace("[Lockable]", "");
        let (pattern, source) = if let Some(start) = body.rfind('(') {
            if body.trim_end().ends_with(')') {
                (
                    body[..start].trim().to_string(),
                    body[start + 1..body.len() - 1].trim().to_string(),
                )
            } else {
                (body.trim().to_string(), String::new())
            }
        } else {
            (body.trim().to_string(), String::new())
        };
        if pattern.is_empty() {
            continue;
        }
        patterns.push(LfsPattern {
            pattern,
            source,
            tracked: tracked_section,
            lockable,
        });
    }
    patterns
}

fn list_locks(git: &Git) -> Result<Vec<LfsLock>> {
    // Prefer local cache so opening the LFS panel does not require the network.
    let out = git.run_allow(
        &["lfs", "locks", "--json", "--local"],
        &[0, 1, 2],
        1_000_000,
    )?;
    if out.code == 0
        && !out.stdout.trim().is_empty()
        && let Ok(rows) = parse_locks_json(&out.stdout)
    {
        return Ok(rows);
    }
    let out = git.run_allow(&["lfs", "locks", "--json"], &[0, 1, 2], 1_000_000)?;
    if out.code != 0 {
        return Ok(Vec::new());
    }
    Ok(parse_locks_json(&out.stdout).unwrap_or_default())
}

fn parse_locks_json(text: &str) -> std::result::Result<Vec<LfsLock>, serde_json::Error> {
    #[derive(Deserialize)]
    struct Owner {
        name: Option<String>,
    }
    #[derive(Deserialize)]
    struct LockJson {
        id: Option<serde_json::Value>,
        path: Option<String>,
        owner: Option<Owner>,
        #[serde(default, rename = "locked_at")]
        locked_at: Option<String>,
    }
    // git-lfs may emit a bare array or { "locks": [...] }
    let trimmed = text.trim();
    let rows: Vec<LockJson> = if trimmed.starts_with('{') {
        #[derive(Deserialize)]
        struct Wrap {
            locks: Vec<LockJson>,
        }
        serde_json::from_str::<Wrap>(trimmed)?.locks
    } else {
        serde_json::from_str(trimmed)?
    };
    Ok(rows
        .into_iter()
        .filter_map(|row| {
            let path = row.path.filter(|p| !p.is_empty())?;
            let id = match row.id {
                Some(serde_json::Value::String(s)) => s,
                Some(serde_json::Value::Number(n)) => n.to_string(),
                _ => String::new(),
            };
            Some(LfsLock {
                id,
                path,
                owner: row.owner.and_then(|o| o.name).unwrap_or_default(),
                locked_at: row.locked_at.unwrap_or_default(),
            })
        })
        .collect())
}

fn sanitize_pattern(pattern: &str) -> Result<String> {
    let trimmed = pattern.trim();
    if trimmed.is_empty() || trimmed.len() > 512 {
        return Err(Error::msg("invalid LFS track pattern"));
    }
    if trimmed.contains('\0')
        || trimmed.contains('\n')
        || trimmed.contains('\r')
        || trimmed.starts_with('-')
    {
        return Err(Error::msg("invalid LFS track pattern"));
    }
    if trimmed.contains("..") {
        return Err(Error::msg("LFS track pattern cannot contain .."));
    }
    Ok(trimmed.to_string())
}

fn sanitize_lock_path(path: &str) -> Result<String> {
    let trimmed = path.trim().trim_start_matches("./");
    check_rel_path(trimmed)?;
    Ok(trimmed.to_string())
}

fn ensure_installed() -> Result<()> {
    match exec_global(&["lfs", "version"], Duration::from_secs(15)) {
        Ok(_) => Ok(()),
        Err(_) => Err(Error::msg(
            "Git LFS is not installed. Install git-lfs and run git lfs install.",
        )),
    }
}

fn parse_ls_line(line: &str) -> Option<LfsFile> {
    // oid [-|*] [size] path…
    let line = line.trim();
    if line.is_empty() {
        return None;
    }
    let mut parts = line.split_whitespace();
    let oid = parts.next()?.to_string();
    let flag = parts.next().unwrap_or("*");
    let next = parts.next()?;
    let (size, path_start) = if next.chars().all(|c| c.is_ascii_digit()) {
        (next.parse::<u64>().ok(), parts.next()?)
    } else {
        (None, next)
    };
    let rest: Vec<&str> = std::iter::once(path_start).chain(parts).collect();
    let path = rest.join(" ");
    if path.is_empty() {
        return None;
    }
    Some(LfsFile {
        path,
        oid,
        size,
        checked_out: flag == "*",
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;

    #[test]
    fn parses_ls_files_lines() {
        let file = parse_ls_line("abcdef0123456789 * 42 assets/logo.png").unwrap();
        assert_eq!(file.path, "assets/logo.png");
        assert_eq!(file.size, Some(42));
        assert!(file.checked_out);
        let missing = parse_ls_line("abcdef0123456789 - docs/big.bin").unwrap();
        assert_eq!(missing.size, None);
        assert!(!missing.checked_out);
    }

    #[test]
    fn parses_track_text_and_locks_json() {
        let patterns = parse_track_text(
            "Listing tracked patterns\n    *.psd [lockable] (.gitattributes)\nListing excluded patterns\n",
        );
        assert_eq!(patterns.len(), 1);
        assert_eq!(patterns[0].pattern, "*.psd");
        assert!(patterns[0].lockable);
        assert!(patterns[0].tracked);

        let locks = parse_locks_json(
            r#"[{"id":"1","path":"assets/a.psd","owner":{"name":"ada"},"locked_at":"2024-01-01T00:00:00Z"}]"#,
        )
        .unwrap();
        assert_eq!(locks.len(), 1);
        assert_eq!(locks[0].path, "assets/a.psd");
        assert_eq!(locks[0].owner, "ada");
    }

    #[test]
    fn status_without_lfs_is_soft() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "x\n").unwrap();
        repo.commit_all("seed");
        let status = status(&repo.root()).unwrap();
        // Either LFS is present (empty file list) or reported as missing.
        if status.installed {
            assert!(status.files.is_empty());
            assert!(status.version.is_some());
        } else {
            assert!(status.version.is_none());
        }
    }
}
