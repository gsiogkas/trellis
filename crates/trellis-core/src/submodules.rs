use crate::error::Result;
use crate::gitcmd::{Git, check_rel_path, combined};
use crate::model::{SubmoduleInfo, SubmoduleStatus};

pub fn status(repo: &str) -> Result<SubmoduleStatus> {
    let git = Git::open(repo)?;
    let out = git.run_allow(
        &["submodule", "status", "--recursive"],
        &[0],
        2_000_000,
    )?;
    let mut modules = Vec::new();
    for line in out.stdout.lines() {
        if let Some(row) = parse_status_line(line) {
            modules.push(row);
        }
    }
    Ok(SubmoduleStatus { modules })
}

pub fn update(repo: &str, path: Option<&str>) -> Result<String> {
    let git = Git::open(repo)?;
    let mut args = vec![
        "submodule",
        "update",
        "--init",
        "--recursive",
    ];
    let owned;
    if let Some(path) = path {
        let clean = sanitize_submodule_path(path)?;
        owned = clean;
        args.push("--");
        args.push(&owned);
    }
    let out = git.run_net(&args)?;
    Ok(combined(&out))
}

fn sanitize_submodule_path(path: &str) -> Result<String> {
    let trimmed = path.trim().trim_start_matches("./");
    check_rel_path(trimmed)?;
    Ok(trimmed.to_string())
}

fn parse_status_line(line: &str) -> Option<SubmoduleInfo> {
    let raw = line.trim_end();
    if raw.is_empty() {
        return None;
    }
    let (status, rest) = match raw.chars().next() {
        Some(' ') => ("clean", &raw[1..]),
        Some('-') => ("uninitialized", &raw[1..]),
        Some('+') => ("modified", &raw[1..]),
        Some('U') => ("conflict", &raw[1..]),
        _ => {
            // Some Git versions indent deeper for nested modules; strip leading spaces then retry.
            let stripped = raw.trim_start();
            if stripped.len() == raw.len() {
                return None;
            }
            return parse_status_line(stripped);
        }
    };
    let rest = rest.trim_start();
    let mut parts = rest.splitn(2, char::is_whitespace);
    let hash = parts.next()?.trim();
    let after = parts.next()?.trim();
    if hash.is_empty() || after.is_empty() {
        return None;
    }
    let (path, describe) = if let Some(start) = after.find(" (") {
        if after.ends_with(')') {
            (
                after[..start].trim().to_string(),
                Some(after[start + 2..after.len() - 1].to_string()),
            )
        } else {
            (after.to_string(), None)
        }
    } else {
        (after.to_string(), None)
    };
    if path.is_empty() {
        return None;
    }
    let short = if hash.len() >= 7 {
        hash[..7].to_string()
    } else {
        hash.to_string()
    };
    Some(SubmoduleInfo {
        path,
        hash: hash.to_string(),
        short,
        status: status.to_string(),
        describe,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;
    use std::fs;
    use std::process::Command;

    #[test]
    fn parses_status_prefixes() {
        let clean = parse_status_line("  abcdef0123456789 path/to/mod (v1.0)").unwrap();
        assert_eq!(clean.status, "clean");
        assert_eq!(clean.path, "path/to/mod");
        assert_eq!(clean.describe.as_deref(), Some("v1.0"));

        let uninit = parse_status_line("-abcdef0123456789 vendor/lib").unwrap();
        assert_eq!(uninit.status, "uninitialized");
        assert!(uninit.describe.is_none());

        let dirty = parse_status_line("+abcdef0123456789 libs/x (heads/main)").unwrap();
        assert_eq!(dirty.status, "modified");
    }

    #[test]
    fn lists_and_updates_a_local_submodule() {
        let child = TestRepo::new();
        fs::write(child.path.join("lib.txt"), "lib\n").unwrap();
        child.commit_all("lib root");

        let parent = TestRepo::new();
        let add = Command::new("git")
            .arg("-C")
            .arg(&parent.path)
            .args([
                "-c",
                "protocol.file.allow=always",
                "submodule",
                "add",
                child.path.to_str().unwrap(),
                "vendor/lib",
            ])
            .env("GIT_AUTHOR_NAME", "Trellis Test")
            .env("GIT_AUTHOR_EMAIL", "test@trellis.local")
            .env("GIT_COMMITTER_NAME", "Trellis Test")
            .env("GIT_COMMITTER_EMAIL", "test@trellis.local")
            .status()
            .unwrap();
        assert!(add.success(), "submodule add failed");
        parent.git(&["config", "protocol.file.allow", "always"]);
        parent.commit_all("add submodule");

        let root = parent.root();
        let listed = super::status(&root).unwrap();
        assert_eq!(listed.modules.len(), 1);
        assert_eq!(listed.modules[0].path, "vendor/lib");
        assert!(
            listed.modules[0].status == "clean" || listed.modules[0].status == "modified",
            "{}",
            listed.modules[0].status
        );

        parent.git(&["submodule", "deinit", "-f", "vendor/lib"]);
        let msg = update(&root, Some("vendor/lib")).unwrap();
        assert!(
            parent.path.join("vendor/lib").join("lib.txt").is_file(),
            "{msg}"
        );
        let again = super::status(&root).unwrap();
        assert_eq!(again.modules.len(), 1);
    }
}
