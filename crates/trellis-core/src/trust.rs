//! Repository trust: what in a repository can run commands when Trellis uses it.
//!
//! Git reads `.git/config` and `.git/hooks` from the repository itself, and
//! some of those settings are commands. `core.fsmonitor` runs on a plain
//! `git status`, filter drivers on status/add, `diff.*.textconv` when a diff
//! is shown, hooks on commit/checkout. A folder from an archive or a shared
//! drive can carry any of them, and opening it in Trellis runs `git status`
//! straight away. (The same happens with `git status` in a terminal; a GUI
//! just makes it easier to open a folder without thinking about it.)
//!
//! [`check`] lists those settings without running Git in a way that could
//! trigger them, so the UI can ask before the first `status`. Trusting stores
//! a fingerprint of exactly what was shown; if the commands change, Trellis
//! asks again.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::error::{Error, Result};
use crate::gitcmd::Git;

/// One setting or hook that can run a command.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TrustRisk {
    /// `config` (a `.git/config` entry) or `hook` (an executable hook file).
    pub kind: String,
    /// Config key, or hook file name.
    pub name: String,
    /// Config value, or the hook's path.
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrustReport {
    /// True when nothing can run, or the user trusted exactly these entries.
    pub trusted: bool,
    pub risks: Vec<TrustRisk>,
    /// Pass back to [`trust`] to remember this set.
    pub fingerprint: String,
}

/// Config keys whose values are commands Git may run (lowercase; `*` is one
/// dotted segment such as a filter or driver name).
const COMMAND_KEYS: &[&str] = &[
    "core.fsmonitor",
    "core.hookspath",
    "core.sshcommand",
    "core.gitproxy",
    "core.askpass",
    "core.editor",
    "core.pager",
    "core.alternaterefscommand",
    "sequence.editor",
    "diff.external",
    "credential.helper",
    "gpg.program",
    "include.path",
    "credential.*.helper",
    "gpg.*.program",
    "filter.*.clean",
    "filter.*.smudge",
    "filter.*.process",
    "diff.*.textconv",
    "diff.*.command",
    "merge.*.driver",
    "remote.*.uploadpack",
    "remote.*.receivepack",
    "includeif.*.path",
];

fn is_command_key(key: &str, value: &str) -> bool {
    // An empty value runs nothing (for credential.helper it clears the list).
    if value.trim().is_empty() {
        return false;
    }
    let key = key.to_lowercase();
    // `true` / `false` select the built-in fsmonitor daemon; only a command is a risk.
    if key == "core.fsmonitor" {
        return !matches!(
            value.trim().to_lowercase().as_str(),
            "" | "true" | "false" | "yes" | "no" | "on" | "off" | "1" | "0"
        );
    }
    COMMAND_KEYS
        .iter()
        .any(|pattern| key_matches(pattern, &key))
}

/// `filter.*.clean` matches `filter.lfs.clean` and `filter.a.b.clean`: the
/// first and last segments must match, `*` covers whatever is between.
fn key_matches(pattern: &str, key: &str) -> bool {
    match pattern.split_once(".*.") {
        None => pattern == key,
        Some((section, name)) => {
            key.starts_with(&format!("{section}."))
                && key.ends_with(&format!(".{name}"))
                && key.len() > section.len() + name.len() + 2
        }
    }
}

/// What in `repo` can run commands, and whether the user already trusted it.
pub fn check(repo: &str) -> Result<TrustReport> {
    let git = Git::open(repo)?;
    let mut risks = config_risks(&git)?;
    risks.extend(hook_risks(&git)?);
    let fingerprint = fingerprint(&risks);
    let trusted = risks.is_empty() || load()?.get(&key_for(git.path())) == Some(&fingerprint);
    Ok(TrustReport {
        trusted,
        risks,
        fingerprint,
    })
}

/// Remember that the user trusts `repo` with the risks behind `fingerprint`.
pub fn trust(repo: &str, fingerprint: &str) -> Result<TrustReport> {
    let git = Git::open(repo)?;
    let current = check(repo)?;
    if current.fingerprint != fingerprint {
        return Err(Error::msg(
            "The repository's commands changed since you reviewed them. Open it again to review.",
        ));
    }
    let mut all = load()?;
    all.insert(key_for(git.path()), fingerprint.to_string());
    save(&all)?;
    check(repo)
}

fn config_risks(git: &Git) -> Result<Vec<TrustRisk>> {
    // --local reads only .git/config and does not follow includes, so nothing
    // in it runs; includes are reported as risks themselves.
    let out = git.run_allow(&["config", "--local", "--list", "-z"], &[0, 1], 512_000)?;
    let mut risks = Vec::new();
    for entry in out.stdout.split('\0') {
        let (key, value) = entry.split_once('\n').unwrap_or((entry, ""));
        if key.is_empty() || !is_command_key(key, value) {
            continue;
        }
        risks.push(TrustRisk {
            kind: "config".into(),
            name: key.to_string(),
            value: value.to_string(),
        });
    }
    Ok(risks)
}

fn hook_risks(git: &Git) -> Result<Vec<TrustRisk>> {
    // Hooks that came with the repository: a core.hooksPath set in its own
    // config (itself reported above), else <common git dir>/hooks. A global
    // core.hooksPath is the user's own setup and is not asked about.
    let local = git.run_allow(
        &["config", "--local", "--get", "core.hooksPath"],
        &[0, 1],
        64_000,
    )?;
    let raw = if local.code == 0 && !local.stdout.trim().is_empty() {
        PathBuf::from(local.stdout.trim())
    } else {
        let common = git.run(&["rev-parse", "--git-common-dir"])?;
        PathBuf::from(common.stdout.trim()).join("hooks")
    };
    let dir = if raw.is_absolute() {
        raw
    } else {
        git.path().join(raw)
    };
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return Ok(Vec::new());
    };
    let mut hooks = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.ends_with(".sample") || !path.is_file() || !is_executable(&path) {
            continue;
        }
        hooks.push(TrustRisk {
            kind: "hook".into(),
            name,
            // Content in the fingerprint: an edited hook is asked about again.
            value: format!(
                "{} ({})",
                path.display(),
                content_tag(&path).unwrap_or_default()
            ),
        });
    }
    hooks.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(hooks)
}

#[cfg(unix)]
fn is_executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(path).is_ok_and(|meta| meta.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn is_executable(_path: &Path) -> bool {
    // Git for Windows runs any hook file with a matching name.
    true
}

fn content_tag(path: &Path) -> Option<String> {
    let bytes = std::fs::read(path).ok()?;
    Some(format!("{} bytes, {:016x}", bytes.len(), fnv1a(&bytes)))
}

/// FNV-1a: stable across Rust versions, unlike `DefaultHasher`.
fn fnv1a(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    hash
}

fn fingerprint(risks: &[TrustRisk]) -> String {
    let mut text = String::new();
    for risk in risks {
        text.push_str(&risk.kind);
        text.push('\u{1f}');
        text.push_str(&risk.name);
        text.push('\u{1f}');
        text.push_str(&risk.value);
        text.push('\u{1e}');
    }
    format!("{:016x}", fnv1a(text.as_bytes()))
}

fn key_for(path: &Path) -> String {
    path.canonicalize()
        .unwrap_or_else(|_| path.to_path_buf())
        .to_string_lossy()
        .to_string()
}

fn store_path() -> PathBuf {
    crate::assist::config_dir().join("trusted-repos.json")
}

fn load() -> Result<BTreeMap<String, String>> {
    match std::fs::read_to_string(store_path()) {
        Ok(text) => Ok(serde_json::from_str(&text).unwrap_or_default()),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(BTreeMap::new()),
        Err(err) => Err(err.into()),
    }
}

fn save(all: &BTreeMap<String, String>) -> Result<()> {
    let path = store_path();
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    std::fs::write(&path, serde_json::to_string_pretty(all)?)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;

    #[test]
    fn recognizes_command_settings() {
        assert!(is_command_key("core.fsmonitor", "touch /tmp/x"));
        assert!(!is_command_key("core.fsmonitor", "true"));
        assert!(!is_command_key("core.fsmonitor", "false"));
        assert!(is_command_key("filter.lfs.clean", "git-lfs clean -- %f"));
        assert!(is_command_key("Filter.Evil.Process", "sh -c x"));
        assert!(is_command_key("diff.pdf.textconv", "pdftotext"));
        assert!(is_command_key("includeIf.gitdir:~/x/.path", "/tmp/x"));
        assert!(is_command_key("remote.origin.uploadpack", "sh -c x"));
        assert!(!is_command_key("remote.origin.url", "https://x"));
        assert!(!is_command_key("filter.clean", "x"));
        assert!(!is_command_key("user.name", "Ada"));
        assert!(!is_command_key("core.filemode", "true"));
        assert!(!is_command_key("credential.helper", ""));
    }

    #[test]
    fn a_plain_repository_is_trusted_without_asking() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let report = check(&repo.root()).unwrap();
        assert!(report.risks.is_empty(), "{:?}", report.risks);
        assert!(report.trusted);
    }

    #[test]
    fn lists_commands_without_running_them() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let marker = repo.path.join("ran.marker");
        let command = format!("touch '{}'; false", marker.display());
        repo.git(&["config", "core.fsmonitor", &command]);
        repo.git(&["config", "filter.x.clean", "cat"]);

        let report = check(&repo.root()).unwrap();
        assert!(!report.trusted);
        let names: Vec<&str> = report.risks.iter().map(|r| r.name.as_str()).collect();
        assert!(names.contains(&"core.fsmonitor"), "{names:?}");
        assert!(names.contains(&"filter.x.clean"), "{names:?}");
        assert!(
            !marker.exists(),
            "checking trust must not run the fsmonitor command"
        );
    }

    #[cfg(unix)]
    #[test]
    fn executable_hooks_are_listed_and_samples_are_not() {
        use std::os::unix::fs::PermissionsExt;
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let hooks = repo.path.join(".git").join("hooks");
        std::fs::create_dir_all(&hooks).unwrap();
        let hook = hooks.join("post-checkout");
        std::fs::write(&hook, "#!/bin/sh\nexit 0\n").unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        std::fs::write(hooks.join("pre-commit.sample"), "#!/bin/sh\n").unwrap();

        let report = check(&repo.root()).unwrap();
        let hooks: Vec<&str> = report
            .risks
            .iter()
            .filter(|r| r.kind == "hook")
            .map(|r| r.name.as_str())
            .collect();
        assert_eq!(hooks, vec!["post-checkout"]);
    }

    #[test]
    fn fingerprint_changes_when_the_commands_change() {
        let one = vec![TrustRisk {
            kind: "config".into(),
            name: "core.fsmonitor".into(),
            value: "a".into(),
        }];
        let mut two = one.clone();
        two[0].value = "b".into();
        assert_ne!(fingerprint(&one), fingerprint(&two));
        assert_eq!(fingerprint(&one), fingerprint(&one.clone()));
    }
}
