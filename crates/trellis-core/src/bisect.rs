use std::path::Path;

use crate::error::{Error, Result};
use crate::gitcmd::{Git, combined};
use crate::model::BisectState;

pub fn state(repo: &str) -> Result<BisectState> {
    let git = Git::open(repo)?;
    let root = git.path();
    if !in_progress(root) {
        return Ok(BisectState {
            in_progress: false,
            current: None,
            current_short: None,
            subject: None,
            steps_left: None,
            first_bad: None,
            log: String::new(),
        });
    }

    let head = git
        .run_allow(&["rev-parse", "HEAD"], &[0, 128], 8_000)?
        .stdout
        .trim()
        .to_string();
    let current = if head.is_empty() { None } else { Some(head) };
    let current_short = current.as_ref().map(|hash| short_hash(hash));
    let subject = current
        .as_ref()
        .and_then(|hash| {
            git.run_allow(&["log", "-1", "--format=%s", hash], &[0, 128], 16_000)
                .ok()
        })
        .map(|out| out.stdout.trim().to_string())
        .filter(|text| !text.is_empty());

    let log = git
        .run_allow(&["bisect", "log"], &[0, 128], 200_000)?
        .stdout;
    let steps_left = parse_steps_left(&log);
    let first_bad = parse_first_bad(&log);

    Ok(BisectState {
        in_progress: true,
        current,
        current_short,
        subject,
        steps_left,
        first_bad,
        log: trim_log(&log),
    })
}

pub fn start(repo: &str, bad: &str, good: &str) -> Result<String> {
    let git = Git::open(repo)?;
    if in_progress(git.path()) {
        return Err(Error::msg(
            "a bisect is already in progress; mark good/bad or reset it first",
        ));
    }
    let bad = git.verify_commit(bad)?;
    let good = git.verify_commit(good)?;
    if bad == good {
        return Err(Error::msg("good and bad commits must be different"));
    }
    let out = git.run_allow(&["bisect", "start", &bad, &good], &[0, 1], 200_000)?;
    if out.code != 0 && !in_progress(git.path()) {
        return Err(Error::msg(combined(&out)));
    }
    Ok(combined(&out))
}

pub fn good(repo: &str, rev: Option<&str>) -> Result<String> {
    mark(repo, "good", rev)
}

pub fn bad(repo: &str, rev: Option<&str>) -> Result<String> {
    mark(repo, "bad", rev)
}

pub fn skip(repo: &str, rev: Option<&str>) -> Result<String> {
    mark(repo, "skip", rev)
}

pub fn reset(repo: &str) -> Result<String> {
    let git = Git::open(repo)?;
    if !in_progress(git.path()) {
        return Err(Error::msg("no bisect is in progress"));
    }
    let out = git.run(&["bisect", "reset"])?;
    Ok(combined(&out))
}

fn mark(repo: &str, kind: &str, rev: Option<&str>) -> Result<String> {
    let git = Git::open(repo)?;
    if !in_progress(git.path()) {
        return Err(Error::msg("no bisect is in progress"));
    }
    let mut args = vec!["bisect", kind];
    let owned;
    if let Some(rev) = rev {
        let hash = git.verify_commit(rev)?;
        owned = hash;
        args.push(&owned);
    }
    let out = git.run_allow(&args, &[0, 1], 200_000)?;
    if out.code != 0 && in_progress(git.path()) {
        // Git sometimes exits 1 when the first bad commit is found.
        let text = combined(&out);
        let flat = text.to_ascii_lowercase().replace('\'', "");
        if flat.contains("first bad commit") {
            return Ok(text);
        }
        return Err(Error::msg(text));
    }
    Ok(combined(&out))
}

pub(crate) fn in_progress(root: &Path) -> bool {
    root.join(".git").join("BISECT_LOG").is_file()
        || root.join(".git").join("BISECT_START").is_file()
}

fn short_hash(hash: &str) -> String {
    if hash.len() >= 7 {
        hash[..7].to_string()
    } else {
        hash.to_string()
    }
}

fn parse_steps_left(log: &str) -> Option<u32> {
    for line in log.lines().rev() {
        let lower = line.to_ascii_lowercase();
        if let Some(idx) = lower.find("steps left") {
            let before = &lower[..idx];
            let digits: String = before
                .chars()
                .rev()
                .take_while(|c| c.is_ascii_digit())
                .collect::<String>()
                .chars()
                .rev()
                .collect();
            if let Ok(n) = digits.parse::<u32>() {
                return Some(n);
            }
        }
        if lower.contains("bisecting:") {
            // "Bisecting: 3 revisions left to test after this"
            let digits: String = lower
                .chars()
                .skip_while(|c| !c.is_ascii_digit())
                .take_while(|c| c.is_ascii_digit())
                .collect();
            if let Ok(n) = digits.parse::<u32>() {
                return Some(n);
            }
        }
    }
    None
}

fn parse_first_bad(log: &str) -> Option<String> {
    for line in log.lines().rev() {
        let trimmed = line.trim();
        let lower = trimmed.to_ascii_lowercase().replace('\'', "");
        if !lower.contains("first bad commit") {
            continue;
        }
        if let Some(start) = trimmed.find('[') {
            if let Some(end) = trimmed[start + 1..].find(']') {
                let hash = trimmed[start + 1..start + 1 + end].trim();
                if !hash.is_empty() {
                    return Some(hash.to_string());
                }
            }
        }
    }
    None
}

fn trim_log(log: &str) -> String {
    let text = log.trim();
    if text.chars().count() > 4000 {
        let mut cut = text.chars().rev().take(4000).collect::<String>();
        cut = cut.chars().rev().collect();
        format!("…\n{cut}")
    } else {
        text.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;
    use std::fs;
    use std::process::Command;

    fn rev_parse(path: &std::path::Path) -> String {
        let out = Command::new("git")
            .arg("-C")
            .arg(path)
            .args(["rev-parse", "HEAD"])
            .output()
            .unwrap();
        assert!(out.status.success());
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    }

    #[test]
    fn finds_first_bad_commit() {
        let repo = TestRepo::new();
        let root = repo.root();
        fs::write(repo.path.join("a.txt"), "good\n").unwrap();
        repo.commit_all("good");
        let good_hash = rev_parse(&repo.path);

        fs::write(repo.path.join("a.txt"), "bad\n").unwrap();
        repo.commit_all("introduce bug");
        fs::write(repo.path.join("a.txt"), "worse\n").unwrap();
        repo.commit_all("still bad");
        let bad_hash = rev_parse(&repo.path);

        let msg = start(&root, &bad_hash, &good_hash).unwrap();
        assert!(state(&root).unwrap().in_progress, "{msg}");

        for _ in 0..8 {
            let st = state(&root).unwrap();
            if st.first_bad.is_some() {
                break;
            }
            if !st.in_progress {
                break;
            }
            let body = fs::read_to_string(repo.path.join("a.txt")).unwrap();
            let out = if body.contains("good") {
                good(&root, None).unwrap()
            } else {
                bad(&root, None).unwrap()
            };
            let flat = out.to_ascii_lowercase().replace('\'', "");
            if flat.contains("first bad commit") {
                break;
            }
        }

        let st = state(&root).unwrap();
        assert!(st.first_bad.is_some(), "log={}", st.log);
        reset(&root).unwrap();
        assert!(!state(&root).unwrap().in_progress);
    }
}
