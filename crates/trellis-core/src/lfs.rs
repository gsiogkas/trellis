use std::time::Duration;

use crate::error::{Error, Result};
use crate::gitcmd::{Git, combined, exec_global};
use crate::model::{LfsFile, LfsStatus};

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
                return Ok(LfsStatus {
                    installed: false,
                    version: None,
                    files: Vec::new(),
                });
            }
            // Older Git prints the "not a git command" on stderr with exit 1
            if message.contains("lfs") && message.contains("not a git command") {
                return Ok(LfsStatus {
                    installed: false,
                    version: None,
                    files: Vec::new(),
                });
            }
            return Ok(LfsStatus {
                installed: false,
                version: None,
                files: Vec::new(),
            });
        }
    };

    let Some(version) = version else {
        return Ok(LfsStatus {
            installed: false,
            version: None,
            files: Vec::new(),
        });
    };

    let git = Git::open(repo)?;
    let out = git.run_allow(&["lfs", "ls-files", "-l"], &[0], 2_000_000)?;
    let mut files = Vec::new();
    for line in out.stdout.lines() {
        if let Some(file) = parse_ls_line(line) {
            files.push(file);
        }
    }

    Ok(LfsStatus {
        installed: true,
        version: Some(version),
        files,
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
