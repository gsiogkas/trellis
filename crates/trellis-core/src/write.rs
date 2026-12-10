use std::path::Path;

use crate::error::{Error, Result};
use crate::gitcmd::{
    Git, check_fs_path, check_ref_name, check_rel_path, check_rev, combined, exec_global,
};
use crate::read;

pub fn stage(repo: &str, paths: &[String]) -> Result<()> {
    let git = Git::open(repo)?;
    let paths = require_paths(paths)?;
    let mut args = vec!["add", "--"];
    args.extend(paths.iter().map(String::as_str));
    git.run(&args)?;
    Ok(())
}

pub fn unstage(repo: &str, paths: &[String]) -> Result<()> {
    let git = Git::open(repo)?;
    let paths = require_paths(paths)?;
    if git.has_head()? {
        let mut args = vec!["restore", "--staged", "--"];
        args.extend(paths.iter().map(String::as_str));
        git.run(&args)?;
    } else {
        let mut args = vec!["rm", "--cached", "--"];
        args.extend(paths.iter().map(String::as_str));
        git.run(&args)?;
    }
    Ok(())
}

pub fn stage_all(repo: &str) -> Result<()> {
    Git::open(repo)?.run(&["add", "-A"])?;
    Ok(())
}

pub fn unstage_all(repo: &str) -> Result<()> {
    let git = Git::open(repo)?;
    if git.has_head()? {
        git.run(&["restore", "--staged", ":/"])?;
    }
    Ok(())
}

pub fn stage_hunk(repo: &str, path: &str, hunk_index: usize, staged: bool) -> Result<()> {
    apply_cached_patch(repo, path, staged, true, hunk_index, |raw| {
        raw.patch_for(path, hunk_index)
    })
}

pub fn stage_lines(
    repo: &str,
    path: &str,
    hunk_index: usize,
    line_indices: &[usize],
    staged: bool,
) -> Result<()> {
    if line_indices.is_empty() {
        return Err(Error::msg("select at least one changed line"));
    }
    let owned: Vec<usize> = line_indices.to_vec();
    apply_cached_patch(repo, path, staged, false, hunk_index, move |raw| {
        raw.patch_for_lines(path, hunk_index, &owned)
    })
}

fn apply_cached_patch(
    repo: &str,
    path: &str,
    staged: bool,
    allow_untracked_file: bool,
    hunk_index: usize,
    patch: impl FnOnce(&crate::diffparse::RawDiff) -> Option<String>,
) -> Result<()> {
    check_rel_path(path)?;
    let raw = read::raw_diff(repo, None, Some(path), staged)?;
    if raw.truncated {
        return Err(Error::msg(
            "diff is too large for partial staging; stage the whole file instead",
        ));
    }
    let Some(patch) = patch(&raw) else {
        return Err(Error::msg(
            "that selection is no longer in the diff; refresh and try again",
        ));
    };
    let git = Git::open(repo)?;
    let mut args = vec!["apply", "--cached", "--whitespace=nowarn"];
    if staged {
        args.push("--reverse");
    }
    args.push("-");
    match git.run_input(&args, patch.as_bytes()) {
        Ok(_) => Ok(()),
        Err(err)
            if allow_untracked_file
                && !staged
                && raw.files.iter().any(|file| file.path == path)
                && looks_untracked(&git, path)? =>
        {
            if hunk_index == 0
                && raw
                    .files
                    .iter()
                    .find(|file| file.path == path)
                    .is_some_and(|file| file.hunks.len() <= 1)
            {
                git.run(&["add", "--", path])?;
                Ok(())
            } else {
                Err(err)
            }
        }
        Err(err) => Err(err),
    }
}

fn looks_untracked(git: &Git, path: &str) -> Result<bool> {
    let out = git.run_allow(
        &["ls-files", "--error-unmatch", "--", path],
        &[0, 1],
        64_000,
    )?;
    Ok(out.code != 0)
}

pub fn discard(repo: &str, paths: &[String]) -> Result<()> {
    let git = Git::open(repo)?;
    let paths = require_paths(paths)?;
    let status = git.status_snapshot()?;
    let mut tracked = Vec::new();
    let mut added = Vec::new();
    let mut untracked = Vec::new();
    for path in &paths {
        let file = status.iter().find(|file| file.0 == *path);
        match file {
            Some((_, true, _)) => untracked.push(path.as_str()),
            Some((_, false, true)) => added.push(path.as_str()),
            _ => tracked.push(path.as_str()),
        }
    }
    if !tracked.is_empty() {
        let mut args = vec!["restore", "--source=HEAD", "--staged", "--worktree", "--"];
        args.extend(tracked);
        git.run(&args)?;
    }
    if !added.is_empty() {
        let mut args = vec!["rm", "-f", "--"];
        args.extend(added);
        git.run(&args)?;
    }
    for path in untracked {
        if path.ends_with('/') {
            git.run(&["clean", "-fd", "--", path])?;
        } else {
            git.run(&["clean", "-f", "--", path])?;
        }
    }
    Ok(())
}

pub fn commit(repo: &str, message: &str, amend: bool) -> Result<String> {
    let message = message.trim();
    if message.is_empty() {
        return Err(Error::msg("write a commit message first"));
    }
    if message.len() > 100_000 {
        return Err(Error::msg("commit message is too long"));
    }
    let git = Git::open(repo)?;
    let mut args = vec!["commit"];
    if amend {
        args.push("--amend");
    }
    args.extend(["-F", "-"]);
    let out = git.run_input(&args, message.as_bytes())?;
    Ok(combined(&out))
}

pub fn switch_branch(repo: &str, name: &str) -> Result<()> {
    check_ref_name(name)?;
    Git::open(repo)?.run(&["switch", name])?;
    Ok(())
}

pub fn create_branch(repo: &str, name: &str, from: Option<&str>, checkout: bool) -> Result<()> {
    check_ref_name(name)?;
    let git = Git::open(repo)?;
    let start = match from.filter(|value| !value.trim().is_empty()) {
        Some(rev) => Some(git.verify_rev(rev)?),
        None => None,
    };
    if checkout {
        match &start {
            Some(hash) => git.run(&["switch", "-c", name, hash])?,
            None => git.run(&["switch", "-c", name])?,
        };
    } else {
        match &start {
            Some(hash) => git.run(&["branch", name, hash])?,
            None => git.run(&["branch", name])?,
        };
    }
    Ok(())
}

pub fn delete_branch(repo: &str, name: &str, force: bool) -> Result<()> {
    check_ref_name(name)?;
    let git = Git::open(repo)?;
    let summary = read::summary(repo)?;
    if summary.branch.as_deref() == Some(name) {
        return Err(Error::msg(
            "switch to another branch before deleting this one",
        ));
    }
    let flag = if force { "-D" } else { "-d" };
    git.run(&["branch", flag, "--", name])?;
    Ok(())
}

pub fn rename_branch(repo: &str, old_name: &str, new_name: &str) -> Result<()> {
    check_ref_name(old_name)?;
    check_ref_name(new_name)?;
    if old_name == new_name {
        return Ok(());
    }
    Git::open(repo)?.run(&["branch", "-m", old_name, new_name])?;
    Ok(())
}

pub fn restore_from_rev(repo: &str, rev: &str, paths: &[String]) -> Result<()> {
    let git = Git::open(repo)?;
    let hash = git.verify_commit(rev)?;
    let paths = require_paths(paths)?;
    let mut args = vec![
        "restore".to_string(),
        format!("--source={hash}"),
        "--worktree".into(),
        "--staged".into(),
        "--".into(),
    ];
    args.extend(paths);
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    git.run(&refs)?;
    Ok(())
}

pub fn merge_abort(repo: &str) -> Result<String> {
    let out = Git::open(repo)?.run(&["merge", "--abort"])?;
    Ok(combined(&out))
}

pub fn merge_continue(repo: &str) -> Result<String> {
    let out = Git::open(repo)?.run(&["merge", "--continue"])?;
    Ok(combined(&out))
}

pub fn cherry_pick_abort(repo: &str) -> Result<String> {
    let out = Git::open(repo)?.run(&["cherry-pick", "--abort"])?;
    Ok(combined(&out))
}

pub fn cherry_pick_continue(repo: &str) -> Result<String> {
    let out = Git::open(repo)?.run(&["cherry-pick", "--continue"])?;
    Ok(combined(&out))
}

pub fn detach(repo: &str, rev: &str) -> Result<()> {
    let git = Git::open(repo)?;
    let hash = git.verify_commit(rev)?;
    git.run(&["switch", "--detach", &hash])?;
    Ok(())
}

pub fn fetch(repo: &str, remote: Option<&str>) -> Result<String> {
    let git = Git::open(repo)?;
    let out = if let Some(remote) = remote.filter(|name| !name.is_empty()) {
        check_ref_name(remote)?;
        git.run_net(&["fetch", "--prune", remote])?
    } else {
        git.run_net(&["fetch", "--prune"])?
    };
    Ok(combined(&out))
}

pub fn pull(repo: &str, mode: Option<&str>) -> Result<String> {
    let git = Git::open(repo)?;
    let mode = mode.unwrap_or("default").trim();
    let out = match mode {
        "fetch" | "fetch-all" => git.run_net(&["fetch", "--all", "--prune"])?,
        "ff-only" => git.run_net(&["pull", "--ff-only"])?,
        "rebase" => git.run_net(&["pull", "--rebase"])?,
        "ff" => git.run_net(&["pull", "--ff"])?,
        _ => git.run_net(&["pull"])?,
    };
    Ok(combined(&out))
}

/// Nearest local branch tip that contains `rev` (GitKraken-style "ghost branch").
pub fn containing_branch(repo: &str, rev: &str) -> Result<Option<String>> {
    let git = Git::open(repo)?;
    let hash = git.verify_commit(rev)?;
    let out = git.run_allow(
        &[
            "name-rev",
            "--name-only",
            "--refs=refs/heads/*",
            "--no-undefined",
            &hash,
        ],
        &[0, 128],
        8_000,
    )?;
    if out.code != 0 {
        return Ok(None);
    }
    let name = out.stdout.trim();
    if name.is_empty() || name == "undefined" {
        return Ok(None);
    }
    // name-rev may return `main` or `main~3`.
    let tip = name.split('~').next().unwrap_or(name).trim();
    if tip.is_empty() {
        Ok(None)
    } else {
        Ok(Some(tip.to_string()))
    }
}

pub fn push(
    repo: &str,
    set_upstream: bool,
    force: bool,
    force_with_lease: bool,
    tags: bool,
) -> Result<String> {
    let git = Git::open(repo)?;
    if force && force_with_lease {
        return Err(Error::msg(
            "choose either force or force-with-lease, not both",
        ));
    }
    let mut args: Vec<String> = vec!["push".into()];
    if force_with_lease {
        args.push("--force-with-lease".into());
    } else if force {
        args.push("--force".into());
    }
    if tags {
        args.push("--tags".into());
    }
    if set_upstream {
        let remotes = git.remotes_list()?;
        let remote = if remotes.iter().any(|name| name == "origin") {
            "origin".to_string()
        } else if remotes.len() == 1 {
            remotes[0].clone()
        } else if remotes.is_empty() {
            return Err(Error::msg("there is no remote to push to"));
        } else {
            return Err(Error::msg(
                "choose a remote named origin, or push the branch that already has an upstream",
            ));
        };
        args.push("-u".into());
        args.push(remote);
        args.push("HEAD".into());
    }
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let out = git.run_net(&refs)?;
    Ok(combined(&out))
}

pub fn stash_push(
    repo: &str,
    message: Option<&str>,
    include_untracked: bool,
    paths: Option<&[String]>,
) -> Result<String> {
    let git = Git::open(repo)?;
    let mut args = vec!["stash".to_string(), "push".into()];
    if include_untracked {
        args.push("-u".into());
    }
    if let Some(message) = message.map(str::trim).filter(|message| !message.is_empty()) {
        args.push("-m".into());
        args.push(message.to_string());
    }
    if let Some(paths) = paths {
        let paths = require_paths(paths)?;
        if !paths.is_empty() {
            args.push("--".into());
            args.extend(paths);
        }
    }
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let out = git.run(&refs)?;
    Ok(combined(&out))
}

pub fn stash_pop(repo: &str, index: u32) -> Result<String> {
    stash_action(repo, "pop", index)
}

pub fn stash_apply(repo: &str, index: u32) -> Result<String> {
    stash_action(repo, "apply", index)
}

pub fn stash_drop(repo: &str, index: u32) -> Result<String> {
    stash_action(repo, "drop", index)
}

fn stash_action(repo: &str, action: &str, index: u32) -> Result<String> {
    if index > 200 {
        return Err(Error::msg("stash index is out of range"));
    }
    let spec = format!("stash@{{{index}}}");
    let out = Git::open(repo)?.run(&["stash", action, &spec])?;
    Ok(combined(&out))
}

pub fn create_tag(repo: &str, name: &str, message: Option<&str>, rev: Option<&str>) -> Result<()> {
    check_ref_name(name)?;
    let git = Git::open(repo)?;
    let mut args = vec!["tag".to_string()];
    let message = message
        .map(str::trim)
        .filter(|message| !message.is_empty())
        .map(str::to_string);
    if message.is_some() {
        args.push("-a".into());
    }
    args.push(name.to_string());
    if let Some(message) = &message {
        args.push("-m".into());
        args.push(message.clone());
    }
    if let Some(rev) = rev.filter(|rev| !rev.trim().is_empty()) {
        args.push(git.verify_commit(rev)?);
    }
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    git.run(&refs)?;
    Ok(())
}

pub fn delete_tag(repo: &str, name: &str) -> Result<()> {
    check_ref_name(name)?;
    Git::open(repo)?.run(&["tag", "-d", "--", name])?;
    Ok(())
}

pub fn clone_repo(url: &str, dest: &str) -> Result<String> {
    check_url(url)?;
    check_fs_path(dest)?;
    crate::engine::require_ready()?;
    if crate::engine::uses_libgit() {
        return Err(Error::msg(
            "Clone needs system Git (credentials/SSH). Install Git or switch the Git engine in Settings.",
        ));
    }
    let destination = Path::new(dest);
    if destination.exists() {
        let mut entries = std::fs::read_dir(destination)?;
        if entries.next().is_some() {
            return Err(Error::msg("the destination folder is not empty"));
        }
    } else if let Some(parent) = destination.parent()
        && !parent.as_os_str().is_empty()
    {
        std::fs::create_dir_all(parent)?;
    }
    exec_global(
        &["clone", "--", url, dest],
        std::time::Duration::from_secs(300),
    )?;
    discover_after(dest)
}

pub fn set_signing(repo: &str, enabled: bool, format: &str) -> Result<crate::model::Summary> {
    let git = Git::open(repo)?;
    git.run(&[
        "config",
        "commit.gpgsign",
        if enabled { "true" } else { "false" },
    ])?;
    let format = format.trim();
    if format == "ssh" || format == "openpgp" {
        git.run(&["config", "gpg.format", format])?;
    } else if format.is_empty() {
        let _ = git.run_allow(&["config", "--unset", "gpg.format"], &[0, 1, 5], 8_000);
    }
    read::summary(repo)
}

pub fn init_repo(path: &str) -> Result<String> {
    check_fs_path(path)?;
    crate::engine::require_ready()?;
    std::fs::create_dir_all(path)?;
    if crate::engine::uses_libgit() {
        let mut opts = git2::RepositoryInitOptions::new();
        opts.initial_head("main");
        git2::Repository::init_opts(path, &opts).map_err(|e| Error::msg(e.message()))?;
    } else {
        exec_global(
            &["init", "-b", "main", "--", path],
            std::time::Duration::from_secs(30),
        )?;
    }
    discover_after(path)
}

fn discover_after(path: &str) -> Result<String> {
    read::discover(path)
}

pub fn revert_commit(repo: &str, rev: &str) -> Result<String> {
    let git = Git::open(repo)?;
    let hash = git.verify_commit(rev)?;
    let out = git.run(&["revert", "--no-edit", &hash])?;
    Ok(combined(&out))
}

pub fn cherry_pick(repo: &str, rev: &str) -> Result<String> {
    let git = Git::open(repo)?;
    let hash = git.verify_commit(rev)?;
    let out = git.run(&["cherry-pick", &hash])?;
    Ok(combined(&out))
}

/// Merge `rev` (branch name or commit) into HEAD. `ff_only` uses `--ff-only`.
pub fn merge(repo: &str, rev: &str, ff_only: bool) -> Result<String> {
    let target = rev.trim();
    if target.is_empty() {
        return Err(Error::msg("choose a branch or commit to merge"));
    }
    if check_ref_name(target).is_err() {
        check_rev(target)?;
    }
    let git = Git::open(repo)?;
    let out = if ff_only {
        git.run(&["merge", "--ff-only", "--no-edit", target])?
    } else {
        git.run(&["merge", "--no-edit", target])?
    };
    Ok(combined(&out))
}

/// Soft-reset HEAD to parent and recommit as a squash onto `onto` is handled in the UI via rebase.
/// This helper merges two consecutive commits with `git reset --soft HEAD~1` then reuses the tip message.
pub fn squash_last(repo: &str) -> Result<String> {
    let git = Git::open(repo)?;
    let msg = git.run(&["log", "-1", "--format=%B"])?.stdout;
    git.run(&["reset", "--soft", "HEAD~1"])?;
    let out = git.run_input(&["commit", "--amend", "-F", "-"], msg.as_bytes())?;
    Ok(combined(&out))
}

pub fn undo_last_commit(repo: &str) -> Result<String> {
    let out = Git::open(repo)?.run(&["reset", "--soft", "HEAD~1"])?;
    Ok(combined(&out))
}

pub fn reset_to(repo: &str, rev: &str, mode: &str) -> Result<String> {
    let flag = match mode {
        "soft" => "--soft",
        "mixed" => "--mixed",
        "hard" => "--hard",
        other => {
            return Err(Error::msg(format!(
                "reset mode must be soft, mixed, or hard (got {other})"
            )));
        }
    };
    let git = Git::open(repo)?;
    let hash = git.verify_commit(rev)?;
    let out = git.run(&["reset", flag, &hash])?;
    Ok(combined(&out))
}

pub fn add_worktree(
    repo: &str,
    path: &str,
    branch: Option<&str>,
    create_branch: bool,
    rev: Option<&str>,
) -> Result<String> {
    check_fs_path(path)?;
    let git = Git::open(repo)?;
    let mut args = vec!["worktree".to_string(), "add".into()];
    if let Some(branch) = branch.map(str::trim).filter(|name| !name.is_empty()) {
        check_ref_name(branch)?;
        if create_branch {
            args.push("-b".into());
        }
        args.push(branch.to_string());
    }
    args.push(path.to_string());
    if let Some(rev) = rev.map(str::trim).filter(|rev| !rev.is_empty()) {
        let hash = git.verify_commit(rev)?;
        args.push(hash);
    }
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let out = git.run(&refs)?;
    Ok(combined(&out))
}

pub fn remove_worktree(repo: &str, path: &str, force: bool) -> Result<String> {
    check_fs_path(path)?;
    let git = Git::open(repo)?;
    let mut args = vec!["worktree", "remove"];
    if force {
        args.push("--force");
    }
    args.push("--");
    args.push(path);
    let out = git.run(&args)?;
    Ok(combined(&out))
}

pub fn conflict_take(repo: &str, path: &str, side: &str) -> Result<()> {
    check_rel_path(path)?;
    let flag = match side {
        "ours" => "--ours",
        "theirs" => "--theirs",
        _ => return Err(Error::msg("choose ours or theirs")),
    };
    let git = Git::open(repo)?;
    git.run(&["checkout", flag, "--", path])?;
    git.run(&["add", "--", path])?;
    Ok(())
}

const CONFLICT_MAX: usize = 400_000;

pub fn conflict_sides(repo: &str, path: &str) -> Result<crate::model::ConflictSides> {
    check_rel_path(path)?;
    let git = Git::open(repo)?;
    let base = stage_blob(&git, 1, path)?;
    let ours = stage_blob(&git, 2, path)?;
    let theirs = stage_blob(&git, 3, path)?;
    let full = git.path().join(path);
    let working_bytes = std::fs::read(&full).unwrap_or_default();
    let binary = looks_binary_bytes(&working_bytes)
        || base
            .as_ref()
            .is_some_and(|b| looks_binary_bytes(b.as_bytes()))
        || ours
            .as_ref()
            .is_some_and(|b| looks_binary_bytes(b.as_bytes()))
        || theirs
            .as_ref()
            .is_some_and(|b| looks_binary_bytes(b.as_bytes()));
    if binary {
        return Ok(crate::model::ConflictSides {
            path: path.to_string(),
            base: None,
            ours: None,
            theirs: None,
            working: String::new(),
            binary: true,
            truncated: false,
        });
    }
    fn clip(text: String) -> (String, bool) {
        if text.len() > CONFLICT_MAX {
            (text.chars().take(CONFLICT_MAX).collect(), true)
        } else {
            (text, false)
        }
    }
    let (working, t0) = clip(String::from_utf8_lossy(&working_bytes).into_owned());
    let (base, t1) = match base {
        Some(text) => {
            let (text, truncated) = clip(text);
            (Some(text), truncated)
        }
        None => (None, false),
    };
    let (ours, t2) = match ours {
        Some(text) => {
            let (text, truncated) = clip(text);
            (Some(text), truncated)
        }
        None => (None, false),
    };
    let (theirs, t3) = match theirs {
        Some(text) => {
            let (text, truncated) = clip(text);
            (Some(text), truncated)
        }
        None => (None, false),
    };
    Ok(crate::model::ConflictSides {
        path: path.to_string(),
        base,
        ours,
        theirs,
        working,
        binary: false,
        truncated: t0 || t1 || t2 || t3,
    })
}

pub fn conflict_resolve(repo: &str, path: &str, text: &str) -> Result<()> {
    check_rel_path(path)?;
    if text.len() > CONFLICT_MAX * 2 {
        return Err(Error::msg(
            "resolved file is too large to write from Trellis",
        ));
    }
    if text.contains('\0') {
        return Err(Error::msg("refusing to write a binary buffer"));
    }
    let git = Git::open(repo)?;
    let full = git.path().join(path);
    if let Some(parent) = full.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&full, text)?;
    git.run(&["add", "--", path])?;
    Ok(())
}

fn stage_blob(git: &Git, stage: u8, path: &str) -> Result<Option<String>> {
    let spec = format!(":{stage}:{path}");
    let out = git.run_allow(&["show", &spec], &[0, 128], 12_000)?;
    if out.code != 0 {
        return Ok(None);
    }
    if looks_binary_bytes(out.stdout.as_bytes()) {
        return Ok(None);
    }
    Ok(Some(out.stdout))
}

fn looks_binary_bytes(bytes: &[u8]) -> bool {
    bytes.contains(&0)
        || bytes
            .iter()
            .filter(|b| **b < 9 || (**b > 13 && **b < 32))
            .count()
            > bytes.len() / 8
}

pub fn identity(repo: &str) -> Result<crate::model::Identity> {
    let git = Git::open(repo)?;
    let name = config_get(&git, "user.name")?;
    let email = config_get(&git, "user.email")?;
    let local_name = config_local(&git, "user.name")?;
    let local_email = config_local(&git, "user.email")?;
    Ok(crate::model::Identity {
        name,
        email,
        local_name,
        local_email,
    })
}

pub fn set_identity(
    repo: &str,
    name: &str,
    email: &str,
    local: bool,
) -> Result<crate::model::Identity> {
    let git = Git::open(repo)?;
    let name = name.trim();
    let email = email.trim();
    if name.is_empty() || email.is_empty() {
        return Err(Error::msg("name and email are required"));
    }
    if local {
        git.run(&["config", "--local", "user.name", name])?;
        git.run(&["config", "--local", "user.email", email])?;
    } else {
        git.run(&["config", "--global", "user.name", name])?;
        git.run(&["config", "--global", "user.email", email])?;
    }
    identity(repo)
}

fn config_get(git: &Git, key: &str) -> Result<String> {
    let out = git.run_allow(&["config", "--get", key], &[0, 1], 8_000)?;
    Ok(out.stdout.trim().to_string())
}

fn config_local(git: &Git, key: &str) -> Result<bool> {
    let out = git.run_allow(&["config", "--local", "--get", key], &[0, 1], 8_000)?;
    Ok(out.code == 0 && !out.stdout.trim().is_empty())
}

fn require_paths(paths: &[String]) -> Result<Vec<String>> {
    if paths.is_empty() {
        return Err(Error::msg("select at least one file"));
    }
    for path in paths {
        check_rel_path(path)?;
    }
    Ok(paths.to_vec())
}

fn check_url(url: &str) -> Result<()> {
    if url.len() < 3
        || url.len() > 2000
        || url.starts_with('-')
        || url.contains([' ', '\n', '\0', '\t'])
    {
        return Err(Error::msg("that URL is not usable"));
    }
    let plausible =
        url.contains("://") || url.starts_with('/') || url.starts_with('.') || url.contains(':');
    if !plausible {
        return Err(Error::msg("that does not look like a Git URL or path"));
    }
    Ok(())
}

impl Git {
    fn status_snapshot(&self) -> Result<Vec<(String, bool, bool)>> {
        let status = read::status(&self.path_string())?;
        Ok(status
            .files
            .into_iter()
            .map(|file| {
                (
                    file.path,
                    file.untracked,
                    file.status == "A" && file.staged && file.old_path.is_none(),
                )
            })
            .collect())
    }

    fn remotes_list(&self) -> Result<Vec<String>> {
        Ok(read::remotes(&self.path_string())?
            .into_iter()
            .map(|remote| remote.name)
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::read::{self, status};
    use crate::testutil::TestRepo;

    #[test]
    fn stages_commits_and_branches() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        stage(&root, &["a.txt".into()]).unwrap();
        let staged = status(&root).unwrap();
        assert!(
            staged
                .files
                .iter()
                .any(|file| file.path == "a.txt" && file.staged)
        );
        commit(&root, "first\n\nBody line.", false).unwrap();
        std::fs::write(repo.path.join("a.txt"), "one\ntwo\n").unwrap();
        let dirty = status(&root).unwrap();
        assert!(dirty.files[0].unstaged);
        create_branch(&root, "feature", None, true).unwrap();
        let summary = read::summary(&root).unwrap();
        assert_eq!(summary.branch.as_deref(), Some("feature"));
        switch_branch(&root, "main").unwrap();
        delete_branch(&root, "feature", false).unwrap();
    }

    #[test]
    fn resets_soft_to_prior_commit() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        stage(&root, &["a.txt".into()]).unwrap();
        commit(&root, "first", false).unwrap();
        let first = read::summary(&root)
            .unwrap()
            .head
            .expect("head after first");
        std::fs::write(repo.path.join("a.txt"), "two\n").unwrap();
        stage(&root, &["a.txt".into()]).unwrap();
        commit(&root, "second", false).unwrap();
        reset_to(&root, &first, "soft").unwrap();
        let summary = read::summary(&root).unwrap();
        assert_eq!(summary.head.as_deref(), Some(first.as_str()));
        let status = status(&root).unwrap();
        assert!(
            status
                .files
                .iter()
                .any(|file| file.path == "a.txt" && file.staged)
        );
    }

    #[test]
    fn stages_selected_lines_inside_a_hunk() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "one\ntwo\nthree\nfour\n").unwrap();
        repo.commit_all("base");
        std::fs::write(
            repo.path.join("a.txt"),
            "one\ntwo\nINSERT\nEXTRA\nthree\nfour\n",
        )
        .unwrap();
        let diff = read::diff(&root, None, Some("a.txt"), false).unwrap();
        let hunk = &diff.files[0].hunks[0];
        let add_indices: Vec<usize> = hunk
            .lines
            .iter()
            .enumerate()
            .filter_map(|(index, line)| {
                (line.kind == "add" && line.text == "INSERT").then_some(index)
            })
            .collect();
        assert_eq!(add_indices.len(), 1);
        stage_lines(&root, "a.txt", 0, &add_indices, false).unwrap();
        let after = status(&root).unwrap();
        let file = after
            .files
            .iter()
            .find(|file| file.path == "a.txt")
            .unwrap();
        assert!(file.staged && file.unstaged);
        let staged = read::diff(&root, None, Some("a.txt"), true).unwrap();
        let staged_adds: Vec<_> = staged.files[0].hunks[0]
            .lines
            .iter()
            .filter(|line| line.kind == "add")
            .map(|line| line.text.as_str())
            .collect();
        assert_eq!(staged_adds, vec!["INSERT"]);
    }

    #[test]
    fn stages_one_hunk_and_leaves_the_other() {
        let repo = TestRepo::new();
        let root = repo.root();
        let original: String = (0..30).map(|n| format!("line {n}\n")).collect();
        std::fs::write(repo.path.join("a.txt"), &original).unwrap();
        repo.commit_all("base");
        let mut lines: Vec<String> = original.lines().map(|line| line.to_string()).collect();
        lines[1] = "changed early".into();
        lines[20] = "changed late".into();
        std::fs::write(repo.path.join("a.txt"), lines.join("\n") + "\n").unwrap();
        let before = read::diff(&root, None, Some("a.txt"), false).unwrap();
        assert!(
            before.files[0].hunks.len() >= 2,
            "expected two hunks, got {}",
            before.files[0].hunks.len()
        );
        stage_hunk(&root, "a.txt", 0, false).unwrap();
        let after = status(&root).unwrap();
        let file = after
            .files
            .iter()
            .find(|file| file.path == "a.txt")
            .unwrap();
        assert!(file.staged && file.unstaged);
    }

    #[test]
    fn discards_a_modification_and_keeps_a_commit() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        std::fs::write(repo.path.join("a.txt"), "changed\n").unwrap();
        discard(&root, &["a.txt".into()]).unwrap();
        let status = status(&root).unwrap();
        assert!(status.files.is_empty());
        let text = std::fs::read_to_string(repo.path.join("a.txt")).unwrap();
        assert_eq!(text, "one\n");
    }

    #[test]
    fn adds_and_removes_a_worktree() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let sibling = repo
            .path
            .parent()
            .unwrap()
            .join(format!("trellis-wt-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&sibling);
        let path = sibling.display().to_string();
        add_worktree(&root, &path, Some("feature-wt"), true, None).unwrap();
        let trees = read::worktrees(&root).unwrap();
        assert!(
            trees.iter().any(|tree| {
                tree.branch.as_deref() == Some("feature-wt") && paths_match(&tree.path, &path)
            }),
            "missing feature-wt worktree; got {trees:?}"
        );
        remove_worktree(&root, &path, true).unwrap();
        let trees = read::worktrees(&root).unwrap();
        assert!(!trees.iter().any(|tree| paths_match(&tree.path, &path)));
        let _ = std::fs::remove_dir_all(&sibling);
    }

    #[test]
    fn removing_a_dirty_worktree_needs_force() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let sibling = repo
            .path
            .parent()
            .unwrap()
            .join(format!("trellis-wt-dirty-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&sibling);
        let path = sibling.display().to_string();
        add_worktree(&root, &path, Some("dirty-wt"), true, None).unwrap();
        std::fs::write(sibling.join("notes.txt"), "unsaved work\n").unwrap();

        // The UI keys its "delete with changes?" question off this refusal.
        let err = remove_worktree(&root, &path, false).unwrap_err();
        let lower = err.message.to_lowercase();
        assert!(
            lower.contains("modified or untracked files") || lower.contains("use --force"),
            "{}",
            err.message
        );
        assert!(sibling.join("notes.txt").exists(), "work must survive");

        remove_worktree(&root, &path, true).unwrap();
        assert!(!sibling.exists());
    }

    #[test]
    fn resolves_a_merge_conflict_with_ours() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "base\n").unwrap();
        repo.commit_all("base");
        repo.git(&["switch", "-c", "feature"]);
        std::fs::write(repo.path.join("a.txt"), "feature\n").unwrap();
        repo.commit_all("feature");
        repo.git(&["switch", "main"]);
        std::fs::write(repo.path.join("a.txt"), "main\n").unwrap();
        repo.commit_all("main");
        let merge = std::process::Command::new("git")
            .arg("-C")
            .arg(&repo.path)
            .args(["merge", "feature"])
            .status()
            .unwrap();
        assert!(!merge.success());
        assert!(status(&root).unwrap().has_conflicts());
        conflict_take(&root, "a.txt", "ours").unwrap();
        assert!(!status(&root).unwrap().has_conflicts());
        let text = std::fs::read_to_string(repo.path.join("a.txt")).unwrap();
        assert!(text.contains("main"));
    }

    #[test]
    fn conflict_sides_exposes_ours_and_theirs() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "base\n").unwrap();
        repo.commit_all("base");
        repo.git(&["switch", "-c", "feature"]);
        std::fs::write(repo.path.join("a.txt"), "feature\n").unwrap();
        repo.commit_all("feature");
        repo.git(&["switch", "main"]);
        std::fs::write(repo.path.join("a.txt"), "main\n").unwrap();
        repo.commit_all("main");
        let merge = std::process::Command::new("git")
            .arg("-C")
            .arg(&repo.path)
            .args(["merge", "feature"])
            .status()
            .unwrap();
        assert!(!merge.success());
        let sides = conflict_sides(&root, "a.txt").unwrap();
        assert!(!sides.binary);
        assert_eq!(sides.ours.as_deref(), Some("main\n"));
        assert_eq!(sides.theirs.as_deref(), Some("feature\n"));
        conflict_resolve(&root, "a.txt", "merged\n").unwrap();
        assert!(!status(&root).unwrap().has_conflicts());
    }

    #[test]
    fn renames_a_local_branch() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        create_branch(&root, "feature", None, true).unwrap();
        assert_eq!(
            read::summary(&root).unwrap().branch.as_deref(),
            Some("feature")
        );
        rename_branch(&root, "feature", "topic").unwrap();
        assert_eq!(
            read::summary(&root).unwrap().branch.as_deref(),
            Some("topic")
        );
        switch_branch(&root, "main").unwrap();
        delete_branch(&root, "topic", false).unwrap();
    }

    #[test]
    fn restores_a_path_from_an_older_revision() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let first = read::summary(&root).unwrap().head.expect("head");
        std::fs::write(repo.path.join("a.txt"), "two\n").unwrap();
        repo.commit_all("second");
        restore_from_rev(&root, &first, &["a.txt".into()]).unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.path.join("a.txt")).unwrap(),
            "one\n"
        );
    }

    #[test]
    fn stash_push_can_limit_to_paths() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        std::fs::write(repo.path.join("b.txt"), "keep\n").unwrap();
        repo.commit_all("first");
        std::fs::write(repo.path.join("a.txt"), "dirty-a\n").unwrap();
        std::fs::write(repo.path.join("b.txt"), "dirty-b\n").unwrap();
        stash_push(&root, Some("path-stash"), false, Some(&["a.txt".into()])).unwrap();
        let after_stash = status(&root).unwrap();
        assert!(!after_stash.files.iter().any(|file| file.path == "a.txt"));
        assert!(after_stash.files.iter().any(|file| file.path == "b.txt"));
        stash_pop(&root, 0).unwrap();
        let restored = status(&root).unwrap();
        assert!(restored.files.iter().any(|file| file.path == "a.txt"));
        assert_eq!(
            std::fs::read_to_string(repo.path.join("a.txt")).unwrap(),
            "dirty-a\n"
        );
    }

    #[test]
    fn merge_brings_in_another_branch() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "base\n").unwrap();
        repo.commit_all("base");
        repo.git(&["switch", "-c", "feature"]);
        std::fs::write(repo.path.join("b.txt"), "feature\n").unwrap();
        repo.commit_all("feature");
        repo.git(&["switch", "main"]);
        merge(&root, "feature", false).unwrap();
        assert!(repo.path.join("b.txt").exists());
        let summary = read::summary(&root).unwrap();
        assert!(summary.head.is_some());
    }

    #[test]
    fn squash_last_folds_tip_into_parent() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        std::fs::write(repo.path.join("a.txt"), "two\n").unwrap();
        repo.commit_all("second");
        squash_last(&root).unwrap();
        let log = Git::open(&root)
            .unwrap()
            .run(&["log", "--oneline"])
            .unwrap()
            .stdout;
        assert_eq!(log.lines().count(), 1);
        assert!(log.contains("second"));
        assert_eq!(
            std::fs::read_to_string(repo.path.join("a.txt")).unwrap(),
            "two\n"
        );
    }

    #[test]
    fn containing_branch_names_the_tip() {
        let repo = TestRepo::new();
        let root = repo.root();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let head = read::summary(&root).unwrap().head.expect("head");
        assert_eq!(
            containing_branch(&root, &head).unwrap().as_deref(),
            Some("main")
        );
        create_branch(&root, "feature", None, true).unwrap();
        std::fs::write(repo.path.join("a.txt"), "two\n").unwrap();
        repo.commit_all("second");
        let feature_head = read::summary(&root).unwrap().head.expect("feature head");
        assert_eq!(
            containing_branch(&root, &feature_head).unwrap().as_deref(),
            Some("feature")
        );
        assert_eq!(
            containing_branch(&root, &head).unwrap().as_deref(),
            Some("main")
        );
    }

    fn paths_match(a: &str, b: &str) -> bool {
        let left = std::path::Path::new(a);
        let right = std::path::Path::new(b);
        match (std::fs::canonicalize(left), std::fs::canonicalize(right)) {
            (Ok(x), Ok(y)) => x == y,
            _ => {
                let norm = |s: &str| {
                    s.replace('\\', "/")
                        .trim_end_matches('/')
                        .to_ascii_lowercase()
                };
                norm(a) == norm(b)
            }
        }
    }
}
