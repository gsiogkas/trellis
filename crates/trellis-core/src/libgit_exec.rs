//! Map common `git` argv patterns onto libgit2 so existing callers keep working.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use git2::{DiffOptions, ObjectType, Oid, Repository, StatusOptions};

use crate::error::{Error, Result};
use crate::gitcmd::{GitBytes, GitOut};

/// Commits the history graph starts from, and a key that changes when any
/// ref moves, appears or disappears. In-process for both engines: no `git`
/// spawn, and no reliance on `for-each-ref` format support.
///
/// `all`: every ref that peels to a commit, plus HEAD (like `git log --all`);
/// otherwise HEAD only.
pub(crate) fn ref_tips(path: &Path, all: bool) -> Result<(Vec<String>, String)> {
    let git = Repository::open(path).map_err(map_err)?;
    let mut tips: Vec<String> = Vec::new();
    let mut key = String::new();
    if let Ok(head) = git.head() {
        key.push_str(head.name().unwrap_or("HEAD"));
        if let Ok(commit) = head.peel_to_commit() {
            let id = commit.id().to_string();
            key.push('=');
            key.push_str(&id);
            tips.push(id);
        }
        key.push('\n');
    }
    if let Ok(refs) = git.references() {
        let mut named: Vec<(String, String)> = Vec::new();
        for reference in refs.flatten() {
            let name = reference.name().unwrap_or("").to_string();
            let target = reference
                .target()
                .map(|oid| oid.to_string())
                .unwrap_or_default();
            let commit = reference.peel_to_commit().ok().map(|c| c.id().to_string());
            named.push((name.clone(), target));
            if all && let Some(id) = commit {
                tips.push(id);
            }
        }
        named.sort();
        for (name, target) in named {
            key.push_str(&name);
            key.push('=');
            key.push_str(&target);
            key.push('\n');
        }
    }
    let mut seen = std::collections::HashSet::new();
    tips.retain(|id| seen.insert(id.clone()));
    Ok((tips, key))
}

pub(crate) fn discover_toplevel(path: &Path) -> Result<PathBuf> {
    let repo = Repository::discover(path).map_err(map_err)?;
    let workdir = repo
        .workdir()
        .ok_or_else(|| Error::msg("bare repositories are not supported with libgit"))?;
    Ok(workdir
        .canonicalize()
        .unwrap_or_else(|_| workdir.to_path_buf()))
}

pub(crate) fn exec(
    repo: Option<&Path>,
    args: &[&str],
    input: Option<Vec<u8>>,
    allow: &[i32],
    max_output: usize,
) -> Result<GitBytes> {
    if let Some(data) = &input {
        LAST_INPUT.with(|cell| {
            *cell.borrow_mut() = String::from_utf8_lossy(data).to_string();
        });
    } else {
        LAST_INPUT.with(|cell| cell.borrow_mut().clear());
    }
    let Some(repo_path) = repo else {
        return global(args, allow);
    };
    let git = Repository::open(repo_path).map_err(map_err)?;
    match dispatch(&git, repo_path, args, max_output) {
        Ok(out) => {
            if allow.contains(&out.code) {
                Ok(out)
            } else {
                Err(Error::msg(if out.stderr.trim().is_empty() {
                    format!("libgit exited with status {}", out.code)
                } else {
                    out.stderr.trim().to_string()
                }))
            }
        }
        Err(err) => Err(err),
    }
}

fn global(args: &[&str], allow: &[i32]) -> Result<GitBytes> {
    match args {
        ["--version"] => ok_text(0, "git version libgit2-trellis\n", ""),
        _ => unsupported(args),
    }
    .and_then(|out| {
        if allow.contains(&out.code) {
            Ok(out)
        } else {
            Err(Error::msg(out.stderr))
        }
    })
}

fn dispatch(
    git: &Repository,
    repo_path: &Path,
    args: &[&str],
    max_output: usize,
) -> Result<GitBytes> {
    if args.is_empty() {
        return unsupported(args);
    }
    match args[0] {
        "rev-parse" => rev_parse(git, repo_path, args),
        "symbolic-ref" => symbolic_ref(git, args),
        "status" => status_porcelain(git, args),
        "log" => log_commits(git, args, max_output),
        "for-each-ref" => for_each_ref(git, args),
        "remote" => remote_cmd(git, args),
        "stash" => stash_cmd(git, args),
        "diff-tree" => diff_tree(git, args),
        "diff-index" | "diff-files" => quiet_diff(git, args),
        "ls-files" => ls_files(git, args),
        "blame" => blame_cmd(git, args, max_output),
        "diff" => diff_cmd(git, args, max_output),
        "show" => show_cmd(git, args, max_output),
        "add" => add_cmd(git, args),
        "commit" => commit_cmd(git, args),
        "branch" => branch_cmd(git, args),
        "tag" => tag_cmd(git, args),
        "checkout" | "switch" => checkout_cmd(git, args),
        "reset" => reset_cmd(git, args),
        "init" => init_cmd(repo_path, args),
        "config" => ok_text(0, "", ""),
        // Intentionally unsupported under libgit — need system Git.
        "rev-list" => ok_text(128, "", ""),
        "fetch" | "pull" | "push" | "clone" | "lfs" | "rebase" | "bisect" | "submodule"
        | "apply" | "cherry-pick" | "revert" | "worktree" => unsupported(args),
        _ => unsupported(args),
    }
}

fn unsupported(args: &[&str]) -> Result<GitBytes> {
    let cmd = args.first().copied().unwrap_or("git");
    Err(Error::msg(format!(
        "libgit cannot run `git {cmd}` yet. Install system Git (Settings → Git engine) for this operation."
    )))
}

fn rev_parse(git: &Repository, repo_path: &Path, args: &[&str]) -> Result<GitBytes> {
    let _ = repo_path;
    if args.contains(&"--show-toplevel") {
        let top = git.workdir().ok_or_else(|| Error::msg("bare repository"))?;
        return ok_text(0, &format!("{}\n", top.display()), "");
    }
    if args
        .iter()
        .any(|a| *a == "--git-dir" || *a == "--absolute-git-dir")
    {
        return ok_text(0, &format!("{}\n", git.path().display()), "");
    }
    if args.contains(&"--abbrev-ref") {
        // Upstream often missing — soft-fail like system git (exit 128).
        if args
            .iter()
            .any(|a| a.contains("@{upstream}") || a.contains("@{u}"))
        {
            return ok_text(128, "", "");
        }
        match git.head() {
            Ok(head) if head.is_branch() => {
                ok_text(0, &format!("{}\n", head.shorthand().unwrap_or("HEAD")), "")
            }
            Ok(_) => ok_text(0, "HEAD\n", ""),
            Err(_) => ok_text(128, "", ""),
        }
    } else if args.contains(&"--verify") {
        let rev = args
            .iter()
            .rev()
            .find(|a| !a.starts_with('-') && **a != "--end-of-options")
            .copied()
            .unwrap_or("HEAD");
        let rev = rev.trim_end_matches("^{commit}");
        match git.revparse_single(rev) {
            Ok(obj) => {
                let oid = obj
                    .peel(ObjectType::Commit)
                    .map(|c| c.id())
                    .unwrap_or(obj.id());
                ok_text(0, &format!("{oid}\n"), "")
            }
            Err(_) => ok_text(128, "", "fatal: Needed a single revision\n"),
        }
    } else if let Some(rev) = args
        .iter()
        .rev()
        .find(|a| !a.starts_with('-') && **a != "rev-parse")
        .copied()
    {
        match git.revparse_single(rev) {
            Ok(obj) => {
                let oid = obj
                    .peel(ObjectType::Commit)
                    .map(|c| c.id())
                    .unwrap_or(obj.id());
                ok_text(0, &format!("{oid}\n"), "")
            }
            Err(_) => ok_text(128, "", "fatal: Needed a single revision\n"),
        }
    } else {
        ok_text(128, "", "fatal: Needed a single revision\n")
    }
}

fn symbolic_ref(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    let short = args.contains(&"--short");
    match git.head() {
        Ok(head) if head.is_branch() => {
            let name = head.shorthand().unwrap_or("HEAD");
            if short {
                ok_text(0, &format!("{name}\n"), "")
            } else {
                ok_text(0, &format!("refs/heads/{name}\n"), "")
            }
        }
        _ => ok_text(1, "", ""),
    }
}

fn status_porcelain(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    let _ = args;
    let mut opts = StatusOptions::new();
    opts.include_untracked(true)
        .recurse_untracked_dirs(true)
        .include_unmodified(false)
        .renames_head_to_index(true)
        .renames_index_to_workdir(true);
    let statuses = git.statuses(Some(&mut opts)).map_err(map_err)?;
    let mut out = String::new();
    for entry in statuses.iter() {
        let status = entry.status();
        let path = entry.path().unwrap_or("");
        if path.is_empty() {
            continue;
        }
        let (x, y) = status_xy(status);
        if x == '!' {
            continue;
        }
        if x == 'R' || y == 'R' {
            let old = entry
                .head_to_index()
                .and_then(|d| {
                    d.old_file()
                        .path()
                        .map(|p| p.to_string_lossy().into_owned())
                })
                .or_else(|| {
                    entry.index_to_workdir().and_then(|d| {
                        d.old_file()
                            .path()
                            .map(|p| p.to_string_lossy().into_owned())
                    })
                })
                .unwrap_or_default();
            out.push(x);
            out.push(y);
            out.push(' ');
            out.push_str(path);
            out.push('\0');
            if !old.is_empty() {
                out.push_str(&old);
                out.push('\0');
            }
        } else {
            out.push(x);
            out.push(y);
            out.push(' ');
            out.push_str(path);
            out.push('\0');
        }
    }
    ok_bytes(0, out.into_bytes(), "")
}

fn status_xy(status: git2::Status) -> (char, char) {
    if status.is_wt_new() && !status.is_index_new() {
        return ('?', '?');
    }
    let mut x = ' ';
    let mut y = ' ';
    if status.is_index_new() {
        x = 'A';
    } else if status.is_index_deleted() {
        x = 'D';
    } else if status.is_index_renamed() {
        x = 'R';
    } else if status.is_index_modified() || status.is_index_typechange() {
        x = 'M';
    }
    if status.is_wt_deleted() {
        y = 'D';
    } else if status.is_wt_renamed() {
        y = 'R';
    } else if status.is_wt_modified() || status.is_wt_typechange() {
        y = 'M';
    } else if status.is_conflicted() {
        x = 'U';
        y = 'U';
    }
    if status.is_wt_new() && status.is_index_new() {
        x = 'A';
        y = ' ';
    }
    (x, y)
}

fn log_commits(git: &Repository, args: &[&str], max_output: usize) -> Result<GitBytes> {
    // The revwalk below has no rename following or pickaxe; ignoring the flags
    // would return the whole history as if it matched.
    if args
        .iter()
        .any(|a| *a == "--follow" || (a.starts_with("-S") && a.len() > 2))
    {
        return Err(Error::msg(
            "File history and code search need system Git. Install Git (Settings → Git engine).",
        ));
    }
    let mut limit = 300usize;
    let mut skip = 0usize;
    let mut grep: Option<String> = None;
    for (i, a) in args.iter().enumerate() {
        if *a == "-n" || *a == "--max-count" {
            if let Some(v) = args.get(i + 1) {
                limit = v.parse().unwrap_or(300);
            }
        } else if let Some(rest) = a.strip_prefix("-n") {
            if !rest.is_empty() {
                limit = rest.parse().unwrap_or(300);
            }
        } else if let Some(rest) = a.strip_prefix("--grep=") {
            grep = Some(rest.to_string());
        } else if let Some(rest) = a.strip_prefix("--skip=") {
            skip = rest.parse().unwrap_or(0);
        }
    }
    let mut revwalk = git.revwalk().map_err(map_err)?;
    // TOPO matches `git log --graph` / system-git `--topo-order` so lanes branch.
    revwalk
        .set_sorting(git2::Sort::TOPOLOGICAL | git2::Sort::TIME)
        .ok();
    let all_refs = args
        .iter()
        .any(|a| matches!(*a, "--branches" | "--tags" | "--remotes" | "--all"));
    if args.contains(&"--stdin") {
        // Pinned start points for paging (one commit id per line).
        let input = LAST_INPUT.with(|cell| cell.borrow().clone());
        for line in input.lines().map(str::trim).filter(|line| !line.is_empty()) {
            let oid = Oid::from_str(line).map_err(map_err)?;
            revwalk.push(oid).map_err(map_err)?;
        }
    } else if all_refs {
        revwalk.push_glob("refs/*").ok();
    } else {
        revwalk.push_head().map_err(map_err)?;
    }

    // Collect ref tips for decoration.
    let mut tip_map: BTreeMap<Oid, Vec<String>> = BTreeMap::new();
    if let Ok(refs) = git.references() {
        for r in refs.flatten() {
            if let (Some(name), Some(oid)) = (r.shorthand(), r.target()) {
                tip_map.entry(oid).or_default().push(name.to_string());
            }
        }
    }

    let mut out = String::new();
    let mut count = 0usize;
    let mut skipped = 0usize;
    for oid in revwalk.flatten() {
        if count >= limit {
            break;
        }
        let commit = match git.find_commit(oid) {
            Ok(c) => c,
            Err(_) => continue,
        };
        let subject = commit.summary().unwrap_or("").to_string();
        if let Some(g) = &grep
            && !subject
                .to_ascii_lowercase()
                .contains(&g.to_ascii_lowercase())
        {
            continue;
        }
        if skipped < skip {
            skipped += 1;
            continue;
        }
        let parents = commit
            .parent_ids()
            .map(|p| p.to_string())
            .collect::<Vec<_>>()
            .join(" ");
        let author = commit.author();
        let name = author.name().unwrap_or("").to_string();
        let email = author.email().unwrap_or("").to_string();
        let secs = author.when().seconds();
        let at = chrono_iso(secs);
        let deco = tip_map.get(&oid).map(|v| v.join(", ")).unwrap_or_default();
        let line = format!(
            "{oid}\u{1f}{parents}\u{1f}{name}\u{1f}{email}\u{1f}{at}\u{1f}{subject}\u{1f}{deco}"
        );
        if out.len() + line.len() + 1 > max_output {
            break;
        }
        out.push_str(&line);
        out.push('\0');
        count += 1;
    }
    ok_bytes(0, out.into_bytes(), "")
}

fn for_each_ref(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    let format = args
        .iter()
        .find_map(|a| a.strip_prefix("--format="))
        .unwrap_or("%(refname:short)");
    let prefix = args
        .iter()
        .find(|a| a.starts_with("refs/"))
        .copied()
        .unwrap_or("refs/heads");
    let mut out = String::new();
    let refs = git
        .references_glob(&format!("{prefix}/*"))
        .map_err(map_err)?;
    let head_name = git
        .head()
        .ok()
        .and_then(|h| h.shorthand().map(|s| s.to_string()));
    for reference in refs.flatten() {
        let name = reference.shorthand().unwrap_or("").to_string();
        let oid = reference
            .target()
            .or_else(|| reference.peel_to_commit().ok().map(|c| c.id()));
        let Some(oid) = oid else { continue };
        let upstream = "";
        let head_mark = if head_name.as_deref() == Some(name.as_str()) {
            "*"
        } else {
            ""
        };
        let at = reference
            .peel_to_commit()
            .ok()
            .map(|c| chrono_iso(c.time().seconds()))
            .unwrap_or_default();
        let line = if format.contains("%(objectname)") {
            format!("{name}\u{1f}{oid}\u{1f}{upstream}\u{1f}{head_mark}\u{1f}{at}\n")
        } else if format.contains("%(refname)") && !format.contains("short") {
            format!("{}\n", reference.name().unwrap_or(""))
        } else {
            format!("{name}\n")
        };
        out.push_str(&line);
    }
    ok_text(0, &out, "")
}

fn remote_cmd(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    if args.get(1) == Some(&"-v") || args.get(1) == Some(&"--verbose") || args.len() == 1 {
        let mut out = String::new();
        for remote_name in git.remotes().map_err(map_err)?.iter().flatten() {
            if let Ok(remote) = git.find_remote(remote_name) {
                let url = remote.url().unwrap_or("");
                out.push_str(&format!("{remote_name}\t{url} (fetch)\n"));
                let push = remote.pushurl().unwrap_or(url);
                out.push_str(&format!("{remote_name}\t{push} (push)\n"));
            }
        }
        return ok_text(0, &out, "");
    }
    unsupported(args)
}

fn stash_cmd(_git: &Repository, args: &[&str]) -> Result<GitBytes> {
    if args.get(1) == Some(&"list") {
        // Stash via libgit2 is awkward without full WIP; empty list is safe.
        return ok_text(0, "", "");
    }
    unsupported(args)
}

fn diff_tree(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    let rev = args
        .iter()
        .rev()
        .find(|a| !a.starts_with('-') && **a != "--")
        .copied()
        .unwrap_or("HEAD");
    let commit = git
        .revparse_single(rev)
        .and_then(|o| o.peel_to_commit())
        .map_err(map_err)?;
    let tree = commit.tree().map_err(map_err)?;
    let parent_tree = commit.parent(0).ok().and_then(|p| p.tree().ok());
    let mut opts = DiffOptions::new();
    let diff = git
        .diff_tree_to_tree(parent_tree.as_ref(), Some(&tree), Some(&mut opts))
        .map_err(map_err)?;
    let mut out = String::new();
    diff.foreach(
        &mut |delta, _| {
            let status = match delta.status() {
                git2::Delta::Added => "A",
                git2::Delta::Deleted => "D",
                git2::Delta::Modified => "M",
                git2::Delta::Renamed => "R",
                git2::Delta::Copied => "C",
                _ => "M",
            };
            let path = delta
                .new_file()
                .path()
                .or_else(|| delta.old_file().path())
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_default();
            out.push_str(status);
            out.push('\t');
            out.push_str(&path);
            out.push('\0');
            true
        },
        None,
        None,
        None,
    )
    .map_err(map_err)?;
    ok_bytes(0, out.into_bytes(), "")
}

fn quiet_diff(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    // diff-index --quiet HEAD / diff-files --quiet → exit 1 if dirty
    let mut opts = StatusOptions::new();
    opts.include_untracked(false);
    let statuses = git.statuses(Some(&mut opts)).map_err(map_err)?;
    let dirty = if args[0] == "diff-index" {
        statuses.iter().any(|e| {
            let s = e.status();
            s.is_index_modified()
                || s.is_index_new()
                || s.is_index_deleted()
                || s.is_wt_modified()
                || s.is_wt_deleted()
        })
    } else {
        statuses.iter().any(|e| {
            let s = e.status();
            s.is_wt_modified() || s.is_wt_deleted() || s.is_wt_typechange()
        })
    };
    ok_text(if dirty { 1 } else { 0 }, "", "")
}

fn ls_files(git: &Repository, _args: &[&str]) -> Result<GitBytes> {
    let index = git.index().map_err(map_err)?;
    let mut out = String::new();
    for entry in index.iter() {
        let path = String::from_utf8_lossy(&entry.path);
        out.push_str(&path);
        out.push('\n');
    }
    ok_text(0, &out, "")
}

fn blame_cmd(git: &Repository, args: &[&str], max_output: usize) -> Result<GitBytes> {
    let path = args
        .iter()
        .rev()
        .find(|a| !a.starts_with('-') && **a != "--" && **a != "HEAD")
        .copied()
        .ok_or_else(|| Error::msg("blame path required"))?;
    let blame = git.blame_file(Path::new(path), None).map_err(map_err)?;
    let mut out = String::new();
    for hunk in blame.iter() {
        let oid = hunk.final_commit_id();
        let commit = git.find_commit(oid).ok();
        let author = commit.as_ref().map(|c| c.author());
        let name = author.as_ref().and_then(|a| a.name()).unwrap_or("unknown");
        let email = author.as_ref().and_then(|a| a.email()).unwrap_or("unknown");
        let when = author.as_ref().map(|a| a.when().seconds()).unwrap_or(0);
        let summary = commit
            .as_ref()
            .and_then(|c| c.summary())
            .unwrap_or("")
            .to_string();
        for line_no in 0..hunk.lines_in_hunk() {
            let final_line = hunk.final_start_line() + line_no;
            let block = format!(
                "{oid} {orig} {final_line} 1\nauthor {name}\nauthor-mail <{email}>\nauthor-time {when}\nauthor-tz +0000\ncommitter {name}\ncommitter-mail <{email}>\ncommitter-time {when}\ncommitter-tz +0000\nsummary {summary}\nfilename {path}\n\t\n",
                orig = hunk.orig_start_line() + line_no,
            );
            if out.len() + block.len() > max_output {
                break;
            }
            out.push_str(&block);
        }
    }
    // Fill line text from file for blame parser that expects \ttext
    if let Ok(blob) = std::fs::read_to_string(git.workdir().unwrap_or(Path::new(".")).join(path)) {
        let mut rebuilt = String::new();
        let lines: Vec<&str> = blob.split_inclusive('\n').collect();
        let mut line_idx = 0usize;
        for hunk in blame.iter() {
            let oid = hunk.final_commit_id();
            let commit = git.find_commit(oid).ok();
            let author = commit.as_ref().map(|c| c.author());
            let name = author.as_ref().and_then(|a| a.name()).unwrap_or("unknown");
            let email = author.as_ref().and_then(|a| a.email()).unwrap_or("unknown");
            let when = author.as_ref().map(|a| a.when().seconds()).unwrap_or(0);
            let summary = commit.as_ref().and_then(|c| c.summary()).unwrap_or("");
            for _ in 0..hunk.lines_in_hunk() {
                let text = lines.get(line_idx).copied().unwrap_or("\n");
                line_idx += 1;
                let final_line = line_idx;
                rebuilt.push_str(&format!(
                    "{oid} {orig} {final_line} 1\nauthor {name}\nauthor-mail <{email}>\nauthor-time {when}\nauthor-tz +0000\nsummary {summary}\nfilename {path}\n\t{text}",
                    orig = final_line,
                ));
                if rebuilt.len() > max_output {
                    break;
                }
            }
        }
        out = rebuilt;
    }
    ok_bytes(0, out.into_bytes(), "")
}

fn diff_cmd(git: &Repository, args: &[&str], max_output: usize) -> Result<GitBytes> {
    let path = args
        .iter()
        .position(|a| *a == "--")
        .and_then(|i| args.get(i + 1))
        .copied();
    let mut opts = DiffOptions::new();
    if let Some(path) = path {
        opts.pathspec(path);
    }
    let diff = git
        .diff_index_to_workdir(None, Some(&mut opts))
        .map_err(map_err)?;
    let mut buf = Vec::new();
    diff.print(git2::DiffFormat::Patch, |_delta, _hunk, line| {
        buf.extend_from_slice(line.content());
        buf.len() < max_output
    })
    .map_err(map_err)?;
    if buf.len() > max_output {
        buf.truncate(max_output);
    }
    ok_bytes(0, buf, "")
}

fn show_cmd(git: &Repository, args: &[&str], max_output: usize) -> Result<GitBytes> {
    // Used for commit file diffs: git show --format= REV -- path
    let rev = args
        .iter()
        .find(|a| !a.starts_with('-') && **a != "show" && **a != "--")
        .copied()
        .unwrap_or("HEAD");
    let path = args
        .iter()
        .position(|a| *a == "--")
        .and_then(|i| args.get(i + 1))
        .copied();
    let commit = git
        .revparse_single(rev)
        .and_then(|o| o.peel_to_commit())
        .map_err(map_err)?;
    let tree = commit.tree().map_err(map_err)?;
    let parent_tree = commit.parent(0).ok().and_then(|p| p.tree().ok());
    let mut opts = DiffOptions::new();
    if let Some(path) = path {
        opts.pathspec(path);
    }
    let diff = git
        .diff_tree_to_tree(parent_tree.as_ref(), Some(&tree), Some(&mut opts))
        .map_err(map_err)?;
    let mut buf = Vec::new();
    diff.print(git2::DiffFormat::Patch, |_d, _h, line| {
        buf.extend_from_slice(line.content());
        buf.len() < max_output
    })
    .map_err(map_err)?;
    ok_bytes(0, buf, "")
}

fn add_cmd(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    let mut index = git.index().map_err(map_err)?;
    if args.iter().any(|a| *a == "-A" || *a == "--all") {
        index
            .add_all(["*"].iter(), git2::IndexAddOption::DEFAULT, None)
            .map_err(map_err)?;
    } else {
        for a in args.iter().skip(1) {
            if a.starts_with('-') {
                continue;
            }
            index.add_path(Path::new(a)).map_err(map_err)?;
        }
    }
    index.write().map_err(map_err)?;
    ok_text(0, "", "")
}

fn commit_cmd(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    // Message comes from -m or from stdin via -F - (handled in exec via env... we
    // pass input into exec; stash it on a thread-local is heavy — read -m first,
    // else require caller to pass -m). Trellis uses -F -; accept either.
    let mut msg = String::new();
    for (i, a) in args.iter().enumerate() {
        if *a == "-m"
            && let Some(m) = args.get(i + 1)
        {
            msg = (*m).to_string();
        }
    }
    if msg.is_empty() {
        // Placeholder: exec() should have set LAST_COMMIT_MSG when -F - used.
        msg = LAST_INPUT.with(|cell| cell.borrow().clone());
    }
    if msg.trim().is_empty() {
        msg = "commit".into();
    }
    let mut index = git.index().map_err(map_err)?;
    let tree_id = index.write_tree().map_err(map_err)?;
    let tree = git.find_tree(tree_id).map_err(map_err)?;
    let sig = git
        .signature()
        .or_else(|_| git2::Signature::now("Trellis", "trellis@local"))
        .map_err(map_err)?;
    let parent = git.head().ok().and_then(|h| h.peel_to_commit().ok());
    let parents: Vec<&git2::Commit> = parent.iter().collect();
    git.commit(Some("HEAD"), &sig, &sig, msg.trim(), &tree, &parents)
        .map_err(map_err)?;
    ok_text(0, "", "")
}

thread_local! {
    static LAST_INPUT: std::cell::RefCell<String> = const { std::cell::RefCell::new(String::new()) };
}

fn branch_cmd(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    if args.len() == 1 || args.get(1) == Some(&"-a") {
        let mut out = String::new();
        let refs = git.branches(None).map_err(map_err)?;
        for (branch, _) in refs.flatten() {
            if let Some(name) = branch.name().ok().flatten() {
                let mark = if branch.is_head() { "* " } else { "  " };
                out.push_str(mark);
                out.push_str(name);
                out.push('\n');
            }
        }
        return ok_text(0, &out, "");
    }
    if args.len() >= 2 && !args[1].starts_with('-') {
        let name = args[1];
        let target = args.get(2).copied().unwrap_or("HEAD");
        let commit = git
            .revparse_single(target)
            .and_then(|o| o.peel_to_commit())
            .map_err(map_err)?;
        git.branch(name, &commit, false).map_err(map_err)?;
        return ok_text(0, "", "");
    }
    unsupported(args)
}

fn tag_cmd(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    if args.get(1) == Some(&"-l") || args.len() == 1 {
        let mut out = String::new();
        let refs = git.tag_names(None).map_err(map_err)?;
        for name in refs.iter().flatten() {
            out.push_str(name);
            out.push('\n');
        }
        return ok_text(0, &out, "");
    }
    unsupported(args)
}

fn checkout_cmd(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    let name = args
        .iter()
        .skip(1)
        .find(|a| !a.starts_with('-'))
        .copied()
        .ok_or_else(|| Error::msg("branch name required"))?;
    let (object, reference) = git.revparse_ext(name).map_err(map_err)?;
    git.checkout_tree(&object, None).map_err(map_err)?;
    match reference {
        Some(r) => {
            let refname = r.name().unwrap_or(name);
            git.set_head(refname).map_err(map_err)?;
        }
        None => {
            git.set_head_detached(object.id()).map_err(map_err)?;
        }
    }
    ok_text(0, "", "")
}

fn reset_cmd(git: &Repository, args: &[&str]) -> Result<GitBytes> {
    // git reset HEAD -- path  (unstage) or git reset --hard
    if args.contains(&"--hard") {
        let head = git
            .head()
            .map_err(map_err)?
            .peel_to_commit()
            .map_err(map_err)?;
        git.reset(head.as_object(), git2::ResetType::Hard, None)
            .map_err(map_err)?;
        return ok_text(0, "", "");
    }
    let mut index = git.index().map_err(map_err)?;
    let paths: Vec<&str> = args
        .iter()
        .skip(1)
        .filter(|a| !a.starts_with('-') && **a != "HEAD")
        .copied()
        .collect();
    if paths.is_empty() {
        return unsupported(args);
    }
    let head_tree = git.head().ok().and_then(|h| h.peel_to_tree().ok());
    if let Some(tree) = head_tree {
        for path in paths {
            let _ = index.remove_path(Path::new(path));
            if let Ok(entry) = tree.get_path(Path::new(path)) {
                let ie = git2::IndexEntry {
                    ctime: git2::IndexTime::new(0, 0),
                    mtime: git2::IndexTime::new(0, 0),
                    dev: 0,
                    ino: 0,
                    mode: entry.filemode() as u32,
                    uid: 0,
                    gid: 0,
                    file_size: 0,
                    id: entry.id(),
                    flags: 0,
                    flags_extended: 0,
                    path: path.as_bytes().to_vec(),
                };
                let _ = index.add(&ie);
            }
        }
        index.write().map_err(map_err)?;
    }
    ok_text(0, "", "")
}

fn init_cmd(path: &Path, _args: &[&str]) -> Result<GitBytes> {
    Repository::init(path).map_err(map_err)?;
    ok_text(
        0,
        &format!("Initialized empty Git repository in {}\n", path.display()),
        "",
    )
}

fn chrono_iso(secs: i64) -> String {
    // Minimal ISO-8601 UTC without chrono crate.
    let days = secs.div_euclid(86400);
    let tod = secs.rem_euclid(86400) as u32;
    let hour = tod / 3600;
    let min = (tod % 3600) / 60;
    let sec = tod % 60;
    // Civil from days since Unix epoch (Howard Hinnant algorithm).
    let z = days + 719468;
    let era = z.div_euclid(146097);
    let doe = (z - era * 146097) as u32;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}-{m:02}-{d:02}T{hour:02}:{min:02}:{sec:02}+00:00")
}

fn ok_text(code: i32, stdout: &str, stderr: &str) -> Result<GitBytes> {
    ok_bytes(code, stdout.as_bytes().to_vec(), stderr)
}

fn ok_bytes(code: i32, stdout: Vec<u8>, stderr: &str) -> Result<GitBytes> {
    Ok(GitBytes {
        code,
        stdout,
        stderr: stderr.to_string(),
        truncated: false,
    })
}

fn map_err(err: git2::Error) -> Error {
    // Keep the raw message so gitcmd can detect locks and retry before mapping
    // to the friendly "Git is busy" text.
    Error::msg(err.message())
}

#[allow(dead_code)]
pub(crate) fn to_out(bytes: GitBytes) -> GitOut {
    GitOut {
        code: bytes.code,
        stdout: String::from_utf8_lossy(&bytes.stdout).to_string(),
        stderr: bytes.stderr,
        truncated: bytes.truncated,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;

    #[test]
    fn libgit_status_and_commit_without_engine_switch() {
        // Call libgit_exec directly so parallel system-git tests stay isolated.
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "hello\n").unwrap();
        let git = Repository::open(&repo.path).unwrap();
        dispatch(&git, &repo.path, &["add", "-A"], 1_000_000).unwrap();
        LAST_INPUT.with(|c| *c.borrow_mut() = "seed".into());
        dispatch(&git, &repo.path, &["commit", "-F", "-"], 1_000_000).unwrap();
        let log = dispatch(
            &git,
            &repo.path,
            &[
                "log",
                "-n",
                "10",
                "--pretty=format:%H%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%D",
            ],
            1_000_000,
        )
        .unwrap();
        let text = String::from_utf8_lossy(&log.stdout);
        assert!(text.contains("seed"));
    }

    #[test]
    fn libgit_log_pages_from_pinned_tips() {
        let repo = TestRepo::new();
        for n in 0..5 {
            std::fs::write(repo.path.join("a.txt"), format!("{n}\n")).unwrap();
            repo.commit_all(&format!("c{n}"));
        }
        let (tips, _) = ref_tips(&repo.path, true).unwrap();
        assert_eq!(tips.len(), 1);
        let git = Repository::open(&repo.path).unwrap();
        LAST_INPUT.with(|c| *c.borrow_mut() = format!("{}\n", tips[0]));
        let page = dispatch(
            &git,
            &repo.path,
            &[
                "log",
                "--skip=1",
                "-n",
                "2",
                "--pretty=format:%s",
                "--stdin",
            ],
            1_000_000,
        )
        .unwrap();
        let text = String::from_utf8_lossy(&page.stdout).to_string();
        let subjects: Vec<&str> = text
            .split('\0')
            .filter(|r| !r.is_empty())
            .map(|r| r.split('\u{1f}').nth(5).unwrap_or(""))
            .collect();
        assert_eq!(subjects, vec!["c3", "c2"]);
    }

    #[test]
    fn ref_key_changes_when_a_ref_moves() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "1\n").unwrap();
        repo.commit_all("one");
        let (_, before) = ref_tips(&repo.path, true).unwrap();
        repo.git(&["branch", "side"]);
        let (_, with_branch) = ref_tips(&repo.path, true).unwrap();
        assert_ne!(before, with_branch);
        let (_, again) = ref_tips(&repo.path, true).unwrap();
        assert_eq!(with_branch, again);
    }
}
