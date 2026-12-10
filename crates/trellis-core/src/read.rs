use std::fs;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::SystemTime;

use crate::diffparse::{self, RawDiff};
use crate::error::{Error, Result};
use crate::gitcmd::Git;
use crate::graph::{self, GraphInput};
use crate::model::*;

pub fn discover(path: &str) -> Result<String> {
    Ok(Git::open(path)?.path_string())
}

pub fn watch_stamp(repo: &str) -> Result<WatchStamp> {
    Ok(WatchStamp {
        token: Git::at_known_root(repo)?.watch_token()?,
    })
}

/// Wait for `.git` filesystem activity (or `timeout_ms`), then return a fresh stamp.
pub fn watch_wait(repo: &str, timeout_ms: u64) -> Result<WatchStamp> {
    crate::watch::wait_for_git_dir(repo, timeout_ms)?;
    watch_stamp(repo)
}

pub fn blame(repo: &str, path: &str, rev: Option<&str>) -> Result<Blame> {
    crate::gitcmd::check_rel_path(path)?;
    Git::open(repo)?.blame(path, rev)
}

pub fn worktrees(repo: &str) -> Result<Vec<WorktreeInfo>> {
    Git::open(repo)?.worktrees()
}

pub fn summary(repo: &str) -> Result<Summary> {
    let git = Git::open(repo)?;
    let mut summary = git.summary_light()?;
    let status = git.status()?;
    summary.dirty = status.is_dirty();
    summary.conflicted = status.has_conflicts();
    Ok(summary)
}

pub fn status(repo: &str) -> Result<Status> {
    Git::open(repo)?.status()
}

pub fn log_commits(repo: &str, limit: u64, all_refs: bool, grep: &str) -> Result<Vec<CommitRow>> {
    Git::open(repo)?.log_commits(limit, all_refs, grep)
}

/// Largest history page. Pages are cheap to ask for again; the cap only
/// bounds one response.
pub const LOG_PAGE_MAX: u64 = 2_000;

/// One page of the history graph: `limit` commits after the first `skip`,
/// walking from `tips` (resolved now when `None`) and continuing the lanes
/// from `state`. Pass back `tips` and `state` from the previous page.
pub fn log_page(
    repo: &str,
    all_refs: bool,
    tips: Option<Vec<String>>,
    skip: u64,
    limit: u64,
    state: Option<crate::graph::GraphState>,
) -> Result<LogPage> {
    Git::open(repo)?.log_page(all_refs, tips, skip, limit, state.unwrap_or_default())
}

/// What a history search narrows by. Empty fields are ignored.
#[derive(Debug, Default, Clone)]
pub struct LogFilter {
    /// Commit message text (`--grep`, fixed string, case-insensitive).
    pub grep: String,
    /// Code change: commits that add or remove this text (`-S`, the pickaxe).
    pub pickaxe: String,
    /// One file's history, following renames (`--follow -- path`).
    pub path: String,
}

/// History narrowed by message, code change, or file (see [`LogFilter`]).
pub fn log_search(
    repo: &str,
    limit: u64,
    all_refs: bool,
    filter: &LogFilter,
) -> Result<Vec<CommitRow>> {
    Git::open(repo)?.log_filtered(limit, all_refs, filter)
}

pub fn branches(repo: &str) -> Result<Vec<Branch>> {
    Git::open(repo)?.branches()
}

pub fn tags(repo: &str) -> Result<Vec<TagInfo>> {
    Git::open(repo)?.tags()
}

pub fn repo_stats(repo: &str) -> Result<RepoStats> {
    Git::open(repo)?.repo_stats()
}

pub fn commit_heatmap(repo: &str, years: u32) -> Result<CommitHeatmap> {
    Git::open(repo)?.commit_heatmap(years)
}

pub fn commits_on_day(repo: &str, date: &str, limit: u64) -> Result<Vec<DayCommit>> {
    Git::open(repo)?.commits_on_day(date, limit)
}

pub fn remotes(repo: &str) -> Result<Vec<Remote>> {
    Git::open(repo)?.remotes()
}

pub fn stashes(repo: &str) -> Result<Vec<Stash>> {
    Git::open(repo)?.stashes()
}

pub fn reflog(repo: &str, limit: u64) -> Result<Vec<ReflogEntry>> {
    Git::open(repo)?.reflog(limit)
}

pub fn diff(repo: &str, rev: Option<&str>, path: Option<&str>, staged: bool) -> Result<Diff> {
    Ok(raw_diff(repo, rev, path, staged)?.view())
}

pub fn diff_range(repo: &str, base: &str, tip: &str, path: Option<&str>) -> Result<Diff> {
    let git = Git::open(repo)?;
    let out = git.diff_range_out(base, tip, path)?;
    Ok(diffparse::parse_diff(&out.stdout, out.truncated).view())
}

pub(crate) fn raw_diff(
    repo: &str,
    rev: Option<&str>,
    path: Option<&str>,
    staged: bool,
) -> Result<RawDiff> {
    let git = Git::open(repo)?;
    let out = git.diff_out(rev, path, staged)?;
    Ok(diffparse::parse_diff(&out.stdout, out.truncated))
}

pub fn commit_files(repo: &str, rev: &str) -> Result<Vec<CommitFile>> {
    Git::open(repo)?.commit_files(rev)
}

pub fn range_files(repo: &str, base: &str, tip: &str) -> Result<Vec<CommitFile>> {
    Git::open(repo)?.range_files(base, tip)
}

pub fn list_files(repo: &str, query: &str, limit: u64) -> Result<FileList> {
    Git::open(repo)?.list_files(query, limit)
}

pub fn list_tree(repo: &str, path: &str) -> Result<Vec<TreeEntry>> {
    if !path.is_empty() {
        crate::gitcmd::check_rel_path(path)?;
    }
    Git::open(repo)?.list_tree(path)
}

pub fn workspace(repo: &str, limit: u64, all_refs: bool) -> Result<Snapshot> {
    let git = Git::open(repo)?;
    let limit = clamp_limit(limit, 300, 5000);
    let status = git.status()?;
    let mut summary = git.summary_light()?;
    summary.dirty = status.is_dirty();
    summary.conflicted = status.has_conflicts();
    thread::scope(|scope| {
        let page = scope.spawn(|| {
            git.log_page(
                all_refs,
                None,
                0,
                limit,
                crate::graph::GraphState::default(),
            )
        });
        let branches = scope.spawn(|| git.branches());
        let tags = scope.spawn(|| git.tags());
        let remotes = scope.spawn(|| git.remotes());
        let stashes = scope.spawn(|| git.stashes());
        let page = join(page.join())?;
        Ok(Snapshot {
            summary,
            status,
            commits: page.commits,
            log_tips: page.tips,
            log_refs_key: page.refs_key,
            log_state: page.state,
            log_more: page.more,
            branches: join(branches.join())?,
            tags: join(tags.join())?,
            remotes: join(remotes.join())?,
            stashes: join(stashes.join())?,
        })
    })
}

fn join<T>(value: thread::Result<Result<T>>) -> Result<T> {
    match value {
        Ok(inner) => inner,
        Err(_) => Err(Error::msg("a git task panicked")),
    }
}

impl Git {
    fn summary_light(&self) -> Result<Summary> {
        let branch_out =
            self.run_allow(&["symbolic-ref", "--short", "HEAD"], &[0, 1, 128], 8_000)?;
        let branch = if branch_out.code == 0 {
            let name = branch_out.stdout.trim();
            if name.is_empty() {
                None
            } else {
                Some(name.to_string())
            }
        } else {
            None
        };
        let head = if self.has_head()? {
            Some(self.run(&["rev-parse", "HEAD"])?.stdout.trim().to_string())
        } else {
            None
        };
        let detached = branch.is_none() && head.is_some();
        let upstream_out = self.run_allow(
            &["rev-parse", "--abbrev-ref", "@{upstream}"],
            &[0, 128],
            8_000,
        )?;
        let upstream = if upstream_out.code == 0 {
            let name = upstream_out.stdout.trim();
            if name.is_empty() {
                None
            } else {
                Some(name.to_string())
            }
        } else {
            None
        };
        let (ahead, behind) = if head.is_some() && upstream.is_some() {
            let counts = self.run_allow(
                &["rev-list", "--left-right", "--count", "HEAD...@{upstream}"],
                &[0, 128],
                16_000,
            )?;
            if counts.code == 0 {
                let mut parts = counts.stdout.split_whitespace();
                (
                    parts.next().and_then(|v| v.parse().ok()).unwrap_or(0),
                    parts.next().and_then(|v| v.parse().ok()).unwrap_or(0),
                )
            } else {
                (0, 0)
            }
        } else {
            (0, 0)
        };
        let path = self.path_string();
        let name = self
            .path()
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| path.clone());
        Ok(Summary {
            path,
            name,
            branch,
            detached,
            head_short: head.as_ref().map(|hash| short_hash(hash)),
            head,
            upstream,
            ahead,
            behind,
            dirty: false,
            conflicted: false,
            rebase_in_progress: self.path().join(".git").join("rebase-merge").is_dir()
                || self.path().join(".git").join("rebase-apply").is_dir(),
            merge_in_progress: self.path().join(".git").join("MERGE_HEAD").is_file(),
            cherry_pick_in_progress: self.path().join(".git").join("CHERRY_PICK_HEAD").is_file(),
            bisect_in_progress: crate::bisect::in_progress(self.path()),
            gpg_sign: self
                .run_allow(
                    &["config", "--get", "--type=bool", "commit.gpgsign"],
                    &[0, 1],
                    8_000,
                )
                .ok()
                .map(|o| o.stdout.trim() == "true")
                .unwrap_or(false),
            signing_format: self
                .run_allow(&["config", "--get", "gpg.format"], &[0, 1], 8_000)
                .ok()
                .map(|o| o.stdout.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_default(),
            signing_key: self
                .run_allow(&["config", "--get", "user.signingkey"], &[0, 1], 8_000)
                .ok()
                .map(|o| o.stdout.trim().to_string())
                .filter(|s| !s.is_empty()),
        })
    }

    fn status(&self) -> Result<Status> {
        let out = self.run(&["status", "--porcelain=v1", "-z"])?;
        Ok(parse_porcelain(&out.stdout))
    }

    fn log_commits(&self, limit: u64, all_refs: bool, grep: &str) -> Result<Vec<CommitRow>> {
        let filter = LogFilter {
            grep: grep.to_string(),
            ..LogFilter::default()
        };
        self.log_filtered(limit, all_refs, &filter)
    }

    fn log_page(
        &self,
        all_refs: bool,
        tips: Option<Vec<String>>,
        skip: u64,
        limit: u64,
        state: crate::graph::GraphState,
    ) -> Result<LogPage> {
        let limit = clamp_limit(limit, 300, LOG_PAGE_MAX);
        let (resolved, refs_key) = crate::libgit_exec::ref_tips(self.path(), all_refs)?;
        let tips = tips.unwrap_or(resolved);
        // Fed to git on stdin: only full object ids, never options.
        if let Some(bad) = tips.iter().find(|tip| {
            !(tip.len() == 40 || tip.len() == 64) || !tip.bytes().all(|b| b.is_ascii_hexdigit())
        }) {
            return Err(Error::msg(format!("not a commit id: {bad}")));
        }
        let empty = |state| LogPage {
            commits: Vec::new(),
            tips: tips.clone(),
            refs_key: refs_key.clone(),
            state,
            more: false,
        };
        if tips.is_empty() {
            return Ok(empty(state));
        }
        let skip_arg = format!("--skip={skip}");
        let limit_arg = limit.to_string();
        let args = [
            "log",
            "--topo-order",
            "--no-color",
            "-z",
            &skip_arg,
            "-n",
            &limit_arg,
            "--pretty=format:%H%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%D",
            "--stdin",
        ];
        let mut input = tips.join("\n");
        input.push('\n');
        let out = self.exec(
            &args,
            Some(input.into_bytes()),
            std::time::Duration::from_secs(120),
            &[0, 128],
            // About 2 KB per commit is generous for subject + decorations.
            (limit as usize).saturating_mul(2_048).max(1_000_000),
        )?;
        if out.code != 0 {
            if out.stderr.contains("does not have any commits") {
                return Ok(empty(state));
            }
            return Err(Error::msg(if out.stderr.trim().is_empty() {
                "could not read history"
            } else {
                out.stderr.trim()
            }));
        }
        let mut drafts = parse_log(&out.stdout, &[]);
        if out.truncated {
            // The last record may be cut off; the next page starts with it.
            drafts.pop();
        }
        let inputs: Vec<GraphInput> = drafts
            .iter()
            .map(|draft| GraphInput {
                hash: draft.hash.clone(),
                parents: draft.parents.clone(),
            })
            .collect();
        let (graphs, next) = graph::layout_from(&state, &inputs);
        for (draft, graph) in drafts.iter_mut().zip(graphs) {
            draft.graph = graph;
        }
        let more = out.truncated || drafts.len() as u64 == limit;
        Ok(LogPage {
            commits: drafts,
            tips,
            refs_key,
            state: next,
            more,
        })
    }

    fn log_filtered(
        &self,
        limit: u64,
        all_refs: bool,
        filter: &LogFilter,
    ) -> Result<Vec<CommitRow>> {
        let limit = clamp_limit(limit, 300, 5000);
        // Avoid an extra `remote -v` round-trip on every history page; %D already
        // carries ref names for chips.
        let remote_names: Vec<String> = Vec::new();
        // Topo order keeps parent/child structure so the lane layout matches
        // `git log --graph` instead of flattening into date order.
        let mut args = vec![
            "log".to_string(),
            "--topo-order".into(),
            "--no-color".into(),
            "-z".into(),
            "-n".into(),
            limit.to_string(),
            "--pretty=format:%H%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%D".into(),
        ];
        if all_refs {
            args.insert(1, "--all".into());
        }
        if !filter.grep.is_empty() {
            args.push("--fixed-strings".into());
            args.push("--regexp-ignore-case".into());
            args.push(format!("--grep={}", filter.grep));
        }
        if !filter.pickaxe.is_empty() {
            // One argument, so a leading `-` in the text cannot become an option.
            args.push(format!("-S{}", filter.pickaxe));
        }
        if !filter.path.is_empty() {
            crate::gitcmd::check_rel_path(&filter.path)?;
            // --follow keeps the history across renames; it needs exactly one path.
            args.push("--follow".into());
            args.push("--".into());
            args.push(filter.path.clone());
        }
        let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
        let out = match self.run_allow(&arg_refs, &[0, 128], 4_000_000) {
            Ok(out) => out,
            Err(err) if err.message.contains("does not have any commits") => return Ok(Vec::new()),
            Err(err) => return Err(err),
        };
        if out.code != 0 {
            if out.stderr.contains("does not have any commits") {
                return Ok(Vec::new());
            }
            if out.stderr.trim().is_empty() && out.stdout.trim().is_empty() {
                return Ok(Vec::new());
            }
            return Err(Error::msg(if out.stderr.trim().is_empty() {
                "could not read history"
            } else {
                out.stderr.trim()
            }));
        }
        let mut drafts = parse_log(&out.stdout, &remote_names);
        let graphs = graph::layout(
            &drafts
                .iter()
                .map(|draft| GraphInput {
                    hash: draft.hash.clone(),
                    parents: draft.parents.clone(),
                })
                .collect::<Vec<_>>(),
        );
        for (draft, graph) in drafts.iter_mut().zip(graphs) {
            draft.graph = graph;
        }
        Ok(drafts)
    }

    fn branches(&self) -> Result<Vec<Branch>> {
        // for-each-ref does not expand log-style %x1f escapes — embed the separator byte.
        let fmt = format!(
            "--format=%(refname:short){s}%(objectname){s}%(upstream:short){s}%(HEAD){s}%(committerdate:iso-strict)",
            s = '\u{1f}'
        );
        let local = self.run(&["for-each-ref", &fmt, "refs/heads"])?;
        let remote = self.run(&["for-each-ref", &fmt, "refs/remotes"])?;
        let mut branches = Vec::new();
        for (stdout, is_remote) in [(&local.stdout, false), (&remote.stdout, true)] {
            for line in stdout.lines() {
                if line.trim().is_empty() {
                    continue;
                }
                let fields: Vec<&str> = line.split('\u{1f}').collect();
                if fields.len() < 5 {
                    continue;
                }
                let name = fields[0].to_string();
                // Skip remote symbolic HEAD (e.g. origin/HEAD).
                if is_remote && (name.ends_with("/HEAD") || name == "HEAD") {
                    continue;
                }
                let hash = fields[1].to_string();
                branches.push(Branch {
                    name,
                    short: short_hash(&hash),
                    hash,
                    upstream: non_empty(fields[2]),
                    current: !is_remote && fields[3].contains('*'),
                    at: fields[4].to_string(),
                    is_remote,
                });
            }
        }
        branches.sort_by(|a, b| {
            b.current
                .cmp(&a.current)
                .then_with(|| a.is_remote.cmp(&b.is_remote))
                .then_with(|| a.name.cmp(&b.name))
        });
        Ok(branches)
    }

    fn tags(&self) -> Result<Vec<TagInfo>> {
        let fmt = format!(
            "--format=%(refname:short){s}%(objectname){s}%(creatordate:iso-strict)",
            s = '\u{1f}'
        );
        let out = self.run(&["for-each-ref", "--sort=-creatordate", &fmt, "refs/tags"])?;
        let mut tags = Vec::new();
        for line in out.stdout.lines() {
            if line.trim().is_empty() {
                continue;
            }
            let fields: Vec<&str> = line.split('\u{1f}').collect();
            if fields.len() < 3 {
                continue;
            }
            let hash = fields[1].to_string();
            tags.push(TagInfo {
                name: fields[0].to_string(),
                short: short_hash(&hash),
                hash,
                at: fields[2].to_string(),
            });
        }
        Ok(tags)
    }

    fn repo_stats(&self) -> Result<RepoStats> {
        let commits = self.count_revs(&["rev-list", "--all", "--count"])?;
        let merges = self.count_revs(&["rev-list", "--all", "--merges", "--count"])?;
        let contributors = {
            let out = self.run_allow(&["shortlog", "-s", "-n", "--all"], &[0], 4_000_000)?;
            out.stdout.lines().filter(|l| !l.trim().is_empty()).count() as u64
        };
        let branches = self.count_refs("refs/heads")?;
        let remote_branches = self.count_refs("refs/remotes")?;
        let tags = self.count_refs("refs/tags")?;
        let last_commit_at = self
            .run_allow(&["log", "--all", "-1", "--format=%cI"], &[0, 128], 8_000)?
            .stdout
            .lines()
            .next()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        // Root commit date without walking the whole history in reverse.
        let first_commit_at = {
            let roots = self.run_allow(
                &["rev-list", "--max-parents=0", "--all"],
                &[0, 128],
                1_000_000,
            )?;
            let mut oldest: Option<String> = None;
            for hash in roots
                .stdout
                .lines()
                .map(str::trim)
                .filter(|h| !h.is_empty())
                .take(64)
            {
                let at = self
                    .run_allow(&["log", "-1", "--format=%cI", hash], &[0, 128], 8_000)?
                    .stdout
                    .lines()
                    .next()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_string);
                match (&oldest, at) {
                    (None, Some(v)) => oldest = Some(v),
                    (Some(a), Some(b)) if b < *a => oldest = Some(b),
                    _ => {}
                }
            }
            oldest
        };
        Ok(RepoStats {
            commits,
            merges,
            contributors,
            branches,
            remote_branches,
            tags,
            first_commit_at,
            last_commit_at,
        })
    }

    fn count_refs(&self, pattern: &str) -> Result<u64> {
        let out = self.run(&["for-each-ref", "--format=%(refname)", pattern])?;
        Ok(out
            .stdout
            .lines()
            .map(str::trim)
            .filter(|line| !line.is_empty() && !line.ends_with("/HEAD"))
            .count() as u64)
    }

    fn count_revs(&self, args: &[&str]) -> Result<u64> {
        let out = self.run_allow(args, &[0, 128], 64_000)?;
        if out.code != 0 {
            return Ok(0);
        }
        Ok(out.stdout.trim().parse::<u64>().unwrap_or(0))
    }

    fn commit_heatmap(&self, years: u32) -> Result<CommitHeatmap> {
        // GitHub-style daily counts by author date. Clamp to keep huge histories usable.
        let years = years.clamp(1, 10);
        let span_days = (years as i64) * 365 - 1;
        let today = chrono_today();
        let from = days_before(&today, span_days);
        let since = format!("{from} 00:00:00");
        let out = self.run_allow(
            &[
                "log",
                "--all",
                "--format=%ad",
                "--date=short",
                &format!("--since={since}"),
            ],
            &[0, 128],
            16_000_000,
        )?;
        let mut counts: std::collections::BTreeMap<String, u32> = std::collections::BTreeMap::new();
        for line in out.stdout.lines() {
            let day = line.trim();
            if day.len() >= 10 {
                *counts.entry(day[..10].to_string()).or_insert(0) += 1;
            }
        }
        let mut days = Vec::with_capacity((span_days as usize) + 8);
        let mut max = 0u32;
        let mut cursor = from.clone();
        loop {
            let count = counts.get(&cursor).copied().unwrap_or(0);
            max = max.max(count);
            days.push(HeatmapDay {
                date: cursor.clone(),
                count,
            });
            if cursor >= today {
                break;
            }
            cursor = next_day(&cursor);
        }
        Ok(CommitHeatmap {
            days,
            max,
            from,
            to: today,
            years,
        })
    }

    fn commits_on_day(&self, date: &str, limit: u64) -> Result<Vec<DayCommit>> {
        let date = date.trim();
        if date.len() < 10 || parse_ymd(date).is_none() {
            return Err(Error::msg("date must be YYYY-MM-DD"));
        }
        let day = &date[..10];
        let until = next_day(day);
        let limit = clamp_limit(limit, 20, 100);
        let n = limit.to_string();
        let since = format!("{day} 00:00:00");
        let until_s = format!("{until} 00:00:00");
        let fmt = format!("--pretty=format:%H{s}%an{s}%aI{s}%s", s = '\u{1f}');
        let out = self.run_allow(
            &[
                "log",
                "--all",
                &fmt,
                &format!("--since={since}"),
                &format!("--until={until_s}"),
                "-n",
                &n,
            ],
            &[0, 128],
            2_000_000,
        )?;
        let mut rows = Vec::new();
        for line in out.stdout.lines() {
            if line.trim().is_empty() {
                continue;
            }
            let fields: Vec<&str> = line.split('\u{1f}').collect();
            if fields.len() < 4 {
                continue;
            }
            let hash = fields[0].to_string();
            rows.push(DayCommit {
                short: short_hash(&hash),
                hash,
                author: fields[1].to_string(),
                at: fields[2].to_string(),
                subject: fields[3].to_string(),
            });
        }
        Ok(rows)
    }

    fn remotes(&self) -> Result<Vec<Remote>> {
        let out = self.run(&["remote", "-v"])?;
        let mut remotes: Vec<Remote> = Vec::new();
        for line in out.stdout.lines() {
            let mut parts = line.split_whitespace();
            let Some(name) = parts.next() else { continue };
            let Some(url) = parts.next() else { continue };
            let kind = parts.next().unwrap_or("");
            if let Some(existing) = remotes.iter_mut().find(|remote| remote.name == name) {
                if kind.contains("push") {
                    existing.push_url = url.to_string();
                }
            } else {
                remotes.push(Remote {
                    name: name.to_string(),
                    fetch_url: url.to_string(),
                    push_url: url.to_string(),
                });
            }
        }
        Ok(remotes)
    }

    fn stashes(&self) -> Result<Vec<Stash>> {
        let out = self.run_allow(
            &["stash", "list", "--pretty=format:%gd%x1f%gs%x1f%H"],
            &[0, 1],
            1_000_000,
        )?;
        if out.code != 0 {
            return Ok(Vec::new());
        }
        let mut stashes = Vec::new();
        for (index, line) in out.stdout.lines().enumerate() {
            if line.trim().is_empty() {
                continue;
            }
            let fields: Vec<&str> = line.split('\u{1f}').collect();
            if fields.len() < 3 {
                continue;
            }
            stashes.push(Stash {
                index: index as u32,
                name: fields[0].to_string(),
                message: fields[1].to_string(),
                hash: fields[2].to_string(),
            });
        }
        Ok(stashes)
    }

    fn reflog(&self, limit: u64) -> Result<Vec<ReflogEntry>> {
        let limit = clamp_limit(limit, 80, 500);
        let n = limit.to_string();
        let out = self.run_allow(
            &[
                "reflog",
                "-n",
                &n,
                "--date=iso-strict",
                "--pretty=format:%gd%x1f%gs%x1f%H%x1f%cI",
            ],
            &[0, 128],
            1_000_000,
        )?;
        if out.code != 0 {
            return Ok(Vec::new());
        }
        let mut entries = Vec::new();
        for line in out.stdout.lines() {
            if line.trim().is_empty() {
                continue;
            }
            let fields: Vec<&str> = line.split('\u{1f}').collect();
            if fields.len() < 4 {
                continue;
            }
            entries.push(ReflogEntry {
                selector: fields[0].to_string(),
                message: fields[1].to_string(),
                hash: fields[2].to_string(),
                at: fields[3].to_string(),
            });
        }
        Ok(entries)
    }

    fn diff_out(
        &self,
        rev: Option<&str>,
        path: Option<&str>,
        staged: bool,
    ) -> Result<crate::gitcmd::GitOut> {
        if let Some(path) = path {
            crate::gitcmd::check_rel_path(path)?;
        }
        if let Some(rev) = rev.filter(|rev| !rev.is_empty()) {
            let hash = self.verify_commit(rev)?;
            let mut args = vec![
                "show",
                "--no-ext-diff",
                "--no-color",
                "--format=",
                "-U3",
                &hash,
            ];
            if let Some(path) = path {
                args.extend(["--", path]);
            }
            return self.run_allow(&args, &[0], 500_000);
        }
        if let Some(path) = path {
            if self.is_untracked(path)? {
                return self.run_allow(
                    &[
                        "diff",
                        "--no-index",
                        "--no-color",
                        "-U3",
                        "--",
                        "/dev/null",
                        path,
                    ],
                    &[0, 1],
                    500_000,
                );
            }
            if staged {
                return self.run_allow(
                    &[
                        "diff",
                        "--cached",
                        "--no-ext-diff",
                        "--no-color",
                        "-U3",
                        "--",
                        path,
                    ],
                    &[0],
                    500_000,
                );
            }
            return self.run_allow(
                &["diff", "--no-ext-diff", "--no-color", "-U3", "--", path],
                &[0],
                500_000,
            );
        }
        if staged {
            self.run_allow(
                &["diff", "--cached", "--no-ext-diff", "--no-color", "-U3"],
                &[0],
                500_000,
            )
        } else {
            self.run_allow(
                &["diff", "--no-ext-diff", "--no-color", "-U3"],
                &[0],
                500_000,
            )
        }
    }

    fn is_untracked(&self, path: &str) -> Result<bool> {
        let out = self.run_allow(
            &["ls-files", "--error-unmatch", "--", path],
            &[0, 1],
            64_000,
        )?;
        Ok(out.code != 0)
    }

    fn watch_token(&self) -> Result<String> {
        // Fingerprint via filesystem + in-process libgit2 — no `git` subprocesses.
        let git_dir = resolve_git_dir(self.path())?;
        let mut parts = Vec::with_capacity(8);
        for name in ["HEAD", "index", "packed-refs", "FETCH_HEAD", "ORIG_HEAD"] {
            parts.push(file_stamp(&git_dir.join(name)));
        }
        parts.push(dir_stamp(&git_dir.join("refs/heads")));
        parts.push(dir_stamp(&git_dir.join("refs/tags")));

        let repo = git2::Repository::open(self.path()).map_err(|err| {
            Error::msg(format!(
                "Could not open repository for watch fingerprint: {err}"
            ))
        })?;
        let has_head = repo.head().is_ok();
        let mut opts = git2::StatusOptions::new();
        opts.include_untracked(true)
            .recurse_untracked_dirs(true)
            .include_ignored(false)
            .include_unmodified(false);
        let statuses = repo.statuses(Some(&mut opts)).map_err(|err| {
            Error::msg(format!(
                "Could not read status for watch fingerprint: {err}"
            ))
        })?;

        let mut index_dirty = false;
        let mut work_dirty = false;
        let mut untracked: Vec<String> = Vec::new();
        for entry in statuses.iter() {
            let status = entry.status();
            if status.is_index_new()
                || status.is_index_modified()
                || status.is_index_deleted()
                || status.is_index_renamed()
                || status.is_index_typechange()
            {
                index_dirty = true;
            }
            if status.is_wt_modified()
                || status.is_wt_deleted()
                || status.is_wt_typechange()
                || status.is_wt_renamed()
            {
                work_dirty = true;
            }
            if status.is_wt_new()
                && let Some(path) = entry.path()
            {
                // Collapse to top-level directory when possible (like `ls-files --directory`).
                let key = path
                    .split_once('/')
                    .map(|(dir, _)| format!("{dir}/"))
                    .unwrap_or_else(|| path.to_string());
                if !untracked.iter().any(|p| p == &key) {
                    untracked.push(key);
                }
            }
        }

        if has_head {
            parts.push(format!("i{}", if index_dirty { 1 } else { 0 }));
        } else {
            parts.push("i-".into());
        }
        parts.push(format!("w{}", if work_dirty { 1 } else { 0 }));

        untracked.sort();
        let mut count = 0u32;
        let mut hash = 0u64;
        for path in &untracked {
            count += 1;
            for byte in path.as_bytes() {
                hash = hash.wrapping_mul(31).wrapping_add(u64::from(*byte));
            }
        }
        parts.push(format!("u{count}:{hash:x}"));
        Ok(parts.join("|"))
    }

    fn worktrees(&self) -> Result<Vec<WorktreeInfo>> {
        let out = self.run(&["worktree", "list", "--porcelain"])?;
        let current = self.path_string();
        Ok(parse_worktrees(&out.stdout, &current))
    }

    fn blame(&self, path: &str, rev: Option<&str>) -> Result<Blame> {
        let mut args = vec!["blame", "--line-porcelain"];
        let rev_owned;
        if let Some(rev) = rev {
            rev_owned = self.verify_commit(rev)?;
            args.push(&rev_owned);
        }
        args.push("--");
        args.push(path);
        let out = self.run_allow(&args, &[0], 3_000_000)?;
        if out.code != 0 {
            return Err(Error::msg(
                out.stderr
                    .trim()
                    .split('\n')
                    .next()
                    .unwrap_or("blame failed")
                    .to_string(),
            ));
        }
        Ok(parse_blame(path, rev, &out.stdout, out.truncated))
    }

    fn commit_files(&self, rev: &str) -> Result<Vec<CommitFile>> {
        let hash = self.verify_commit(rev)?;
        let out = self.run(&[
            "diff-tree",
            "--no-commit-id",
            "--root",
            "-r",
            "-z",
            "--name-status",
            &hash,
        ])?;
        Ok(parse_name_status(&out.stdout))
    }

    fn range_files(&self, base: &str, tip: &str) -> Result<Vec<CommitFile>> {
        let left = self.verify_rev(base)?;
        let right = self.verify_rev(tip)?;
        let range = format!("{left}...{right}");
        let out = self.run(&["diff", "--name-status", "-z", &range])?;
        Ok(parse_name_status(&out.stdout))
    }

    fn diff_range_out(
        &self,
        base: &str,
        tip: &str,
        path: Option<&str>,
    ) -> Result<crate::gitcmd::GitOut> {
        if let Some(path) = path {
            crate::gitcmd::check_rel_path(path)?;
        }
        let left = self.verify_rev(base)?;
        let right = self.verify_rev(tip)?;
        let range = format!("{left}...{right}");
        let mut args = vec![
            "diff".to_string(),
            "--no-ext-diff".into(),
            "--no-color".into(),
            "-U3".into(),
            range,
        ];
        if let Some(path) = path {
            args.push("--".into());
            args.push(path.to_string());
        }
        let refs: Vec<&str> = args.iter().map(String::as_str).collect();
        self.run_allow(&refs, &[0], 500_000)
    }

    fn list_tree(&self, path: &str) -> Result<Vec<TreeEntry>> {
        let prefix = path.trim_matches('/');
        let mut entries = Vec::new();
        let mut seen = std::collections::BTreeSet::new();
        if self.has_head()? {
            let spec = if prefix.is_empty() {
                "HEAD:".to_string()
            } else {
                format!("HEAD:{prefix}")
            };
            let out = self.run_allow(&["ls-tree", "-z", &spec], &[0, 128], 2_000_000)?;
            if out.code == 0 {
                for record in out.stdout.split('\0') {
                    if record.is_empty() {
                        continue;
                    }
                    // mode SP type SP hash TAB name
                    let Some((_, rest)) = record.split_once('\t') else {
                        continue;
                    };
                    let name = rest.to_string();
                    if name.is_empty() || name.contains('/') {
                        continue;
                    }
                    let kind = if record.contains(" tree ") {
                        "dir"
                    } else {
                        "file"
                    };
                    let full = if prefix.is_empty() {
                        name.clone()
                    } else {
                        format!("{prefix}/{name}")
                    };
                    seen.insert(full.clone());
                    entries.push(TreeEntry {
                        name,
                        path: full,
                        kind: kind.into(),
                    });
                }
            }
        }
        // Surface untracked paths at this depth so new files appear in the explorer.
        let status = self.status()?;
        for file in status.files {
            if !file.untracked {
                continue;
            }
            let rel = if prefix.is_empty() {
                file.path.trim_end_matches('/').to_string()
            } else if file.path == format!("{prefix}/") || file.path == prefix {
                continue;
            } else if let Some(rest) = file.path.strip_prefix(&format!("{prefix}/")) {
                rest.trim_end_matches('/').to_string()
            } else {
                continue;
            };
            let name = rel.split('/').next().unwrap_or("").to_string();
            if name.is_empty() {
                continue;
            }
            let full = if prefix.is_empty() {
                name.clone()
            } else {
                format!("{prefix}/{name}")
            };
            if !seen.insert(full.clone()) {
                continue;
            }
            let kind = if rel.contains('/') || file.path.ends_with('/') {
                "dir"
            } else {
                "file"
            };
            entries.push(TreeEntry {
                name,
                path: full,
                kind: kind.into(),
            });
        }
        entries.sort_by(|a, b| match (a.kind.as_str(), b.kind.as_str()) {
            ("dir", "file") => std::cmp::Ordering::Less,
            ("file", "dir") => std::cmp::Ordering::Greater,
            _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
        });
        Ok(entries)
    }

    fn list_files(&self, query: &str, limit: u64) -> Result<FileList> {
        let limit = clamp_limit(limit, 200, 2000) as usize;
        let out = self.run_allow(&["ls-files", "-z"], &[0], 8_000_000)?;
        let needle = query.trim().to_lowercase();
        let mut total = 0;
        let mut shown = Vec::new();
        for path in out.stdout.split('\0') {
            if path.is_empty() {
                continue;
            }
            if !needle.is_empty() && !path.to_lowercase().contains(&needle) {
                continue;
            }
            total += 1;
            if shown.len() < limit {
                shown.push(path.to_string());
            }
        }
        let cap = if needle.is_empty() {
            limit.min(200)
        } else {
            limit
        };
        if needle.is_empty() && shown.len() > cap {
            shown.truncate(cap);
        }
        Ok(FileList {
            truncated: out.truncated || shown.len() < total,
            total,
            shown,
        })
    }
}

pub(crate) fn parse_porcelain(data: &str) -> Status {
    let parts: Vec<&str> = data.split('\0').filter(|part| !part.is_empty()).collect();
    let mut files = Vec::new();
    let mut index = 0;
    while index < parts.len() {
        let record = parts[index];
        index += 1;
        let bytes = record.as_bytes();
        if bytes.len() < 4 {
            continue;
        }
        let x = bytes[0] as char;
        let y = bytes[1] as char;
        if x == '!' || y == '!' {
            continue;
        }
        let path = record[3..].to_string();
        let mut old_path = None;
        if (x == 'R' || x == 'C' || y == 'R' || y == 'C') && index < parts.len() {
            old_path = Some(parts[index].to_string());
            index += 1;
        }
        let untracked = x == '?' && y == '?';
        let conflicted = matches!((x, y), ('U', _) | (_, 'U') | ('A', 'A') | ('D', 'D'));
        let staged = !untracked && !conflicted && x != ' ' && x != '?';
        let unstaged = !untracked && !conflicted && y != ' ' && y != '?';
        let status = if untracked {
            "?".to_string()
        } else if conflicted {
            "U".to_string()
        } else if x == 'R' || y == 'R' {
            "R".to_string()
        } else if x == 'A' || y == 'A' {
            "A".to_string()
        } else if x == 'D' || y == 'D' {
            "D".to_string()
        } else {
            "M".to_string()
        };
        files.push(FileChange {
            path,
            old_path,
            status,
            staged,
            unstaged: unstaged || untracked,
            untracked,
            conflicted,
        });
    }
    files.sort_by(|a, b| rank(a).cmp(&rank(b)).then_with(|| a.path.cmp(&b.path)));
    Status { files }
}

fn rank(file: &FileChange) -> u8 {
    if file.conflicted {
        0
    } else if file.staged && file.unstaged {
        1
    } else if file.staged {
        2
    } else if file.untracked {
        4
    } else {
        3
    }
}

fn parse_log(text: &str, remotes: &[String]) -> Vec<CommitRow> {
    text.split('\0')
        .filter(|record| !record.trim().is_empty())
        .filter_map(|record| {
            let fields: Vec<&str> = record.trim().split('\u{1f}').collect();
            if fields.len() < 7 {
                return None;
            }
            let hash = fields[0].trim();
            if hash.len() < 7 {
                return None;
            }
            let parents = if fields[1].trim().is_empty() {
                Vec::new()
            } else {
                fields[1]
                    .split_whitespace()
                    .map(|parent| parent.to_string())
                    .collect()
            };
            Some(CommitRow {
                short: short_hash(hash),
                hash: hash.to_string(),
                parents,
                author: fields[2].to_string(),
                email: fields[3].to_string(),
                at: fields[4].to_string(),
                subject: fields[5].to_string(),
                refs: chips(fields[6], remotes),
                graph: GraphRow {
                    lane: 0,
                    color: 0,
                    columns: 1,
                    top: vec![None],
                    bottom: vec![None],
                    forks: Vec::new(),
                },
            })
        })
        .collect()
}

fn chips(raw: &str, remotes: &[String]) -> Vec<RefChip> {
    let raw = raw.trim();
    if raw.is_empty() {
        return Vec::new();
    }
    raw.split(", ")
        .filter(|part| !part.is_empty())
        .map(|part| {
            if let Some(name) = part.strip_prefix("HEAD -> ") {
                RefChip {
                    name: name.to_string(),
                    kind: "head".into(),
                }
            } else if part == "HEAD" {
                RefChip {
                    name: "HEAD".into(),
                    kind: "head".into(),
                }
            } else if let Some(name) = part.strip_prefix("tag: ") {
                RefChip {
                    name: name.to_string(),
                    kind: "tag".into(),
                }
            } else if remotes
                .iter()
                .any(|remote| part.starts_with(&format!("{remote}/")))
            {
                RefChip {
                    name: part.to_string(),
                    kind: "remote".into(),
                }
            } else {
                RefChip {
                    name: part.to_string(),
                    kind: "branch".into(),
                }
            }
        })
        .collect()
}

fn parse_name_status(data: &str) -> Vec<CommitFile> {
    let parts: Vec<&str> = data.split('\0').filter(|part| !part.is_empty()).collect();
    let mut files = Vec::new();
    let mut index = 0;
    while index < parts.len() {
        let status = parts[index];
        index += 1;
        if status.starts_with('R') || status.starts_with('C') {
            let old_path = parts.get(index).unwrap_or(&"").to_string();
            index += 1;
            let path = parts.get(index).unwrap_or(&"").to_string();
            index += 1;
            files.push(CommitFile {
                path,
                old_path: Some(old_path),
                status: status.chars().next().unwrap_or('R').to_string(),
            });
        } else if index <= parts.len() {
            let path = parts.get(index).unwrap_or(&"").to_string();
            index += 1;
            if path.is_empty() {
                continue;
            }
            files.push(CommitFile {
                path,
                old_path: None,
                status: status.to_string(),
            });
        }
    }
    files
}

fn non_empty(value: &str) -> Option<String> {
    let value = value.trim();
    if value.is_empty() {
        None
    } else {
        Some(value.to_string())
    }
}

pub(crate) fn short_hash(hash: &str) -> String {
    hash.chars().take(7).collect()
}

pub(crate) fn clamp_limit(value: u64, default: u64, max: u64) -> u64 {
    if value == 0 { default } else { value.min(max) }
}

fn parse_worktrees(data: &str, current: &str) -> Vec<WorktreeInfo> {
    let mut trees = Vec::new();
    let mut path = String::new();
    let mut head = String::new();
    let mut branch = None;
    let mut bare = false;
    let mut locked = false;
    let mut prunable = false;
    let flush = |trees: &mut Vec<WorktreeInfo>,
                 path: &mut String,
                 head: &mut String,
                 branch: &mut Option<String>,
                 bare: &mut bool,
                 locked: &mut bool,
                 prunable: &mut bool,
                 current: &str| {
        if path.is_empty() {
            return;
        }
        let head_hash = head.clone();
        trees.push(WorktreeInfo {
            current: same_path(path, current),
            path: std::mem::take(path),
            short: short_hash(&head_hash),
            head: head_hash,
            branch: branch.take(),
            bare: std::mem::take(bare),
            locked: std::mem::take(locked),
            prunable: std::mem::take(prunable),
        });
        head.clear();
    };
    for line in data.lines() {
        if line.is_empty() {
            flush(
                &mut trees,
                &mut path,
                &mut head,
                &mut branch,
                &mut bare,
                &mut locked,
                &mut prunable,
                current,
            );
            continue;
        }
        if let Some(value) = line.strip_prefix("worktree ") {
            flush(
                &mut trees,
                &mut path,
                &mut head,
                &mut branch,
                &mut bare,
                &mut locked,
                &mut prunable,
                current,
            );
            path = value.to_string();
        } else if let Some(value) = line.strip_prefix("HEAD ") {
            head = value.to_string();
        } else if let Some(value) = line.strip_prefix("branch ") {
            branch = Some(
                value
                    .strip_prefix("refs/heads/")
                    .unwrap_or(value)
                    .to_string(),
            );
        } else if line == "detached" {
            branch = None;
        } else if line == "bare" {
            bare = true;
        } else if line.starts_with("locked") {
            locked = true;
        } else if line.starts_with("prunable") {
            prunable = true;
        }
    }
    flush(
        &mut trees,
        &mut path,
        &mut head,
        &mut branch,
        &mut bare,
        &mut locked,
        &mut prunable,
        current,
    );
    trees
}

fn same_path(a: &str, b: &str) -> bool {
    let a = Path::new(a);
    let b = Path::new(b);
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(left), Ok(right)) => left == right,
        _ => a == b,
    }
}

fn parse_blame(path: &str, rev: Option<&str>, data: &str, truncated: bool) -> Blame {
    let mut lines = Vec::new();
    let mut hash = String::new();
    let mut author = String::new();
    let mut at = String::new();
    let mut subject = String::new();
    let mut line_no = 0u32;
    for raw in data.lines() {
        if let Some(text) = raw.strip_prefix('\t') {
            if line_no == 0 {
                line_no = (lines.len() as u32).saturating_add(1);
            }
            lines.push(BlameLine {
                line: line_no,
                text: text.to_string(),
                hash: hash.clone(),
                short: short_hash(&hash),
                author: author.clone(),
                at: at.clone(),
                subject: subject.clone(),
            });
            line_no = line_no.saturating_add(1);
            if lines.len() >= 4000 {
                return Blame {
                    path: path.to_string(),
                    rev: rev.map(str::to_string),
                    lines,
                    truncated: true,
                };
            }
            continue;
        }
        if raw.is_empty() {
            continue;
        }
        if let Some(name) = raw.strip_prefix("author ") {
            author = name.to_string();
            continue;
        }
        if let Some(time) = raw.strip_prefix("author-time ") {
            if let Ok(secs) = time.parse::<i64>() {
                at = chrono_like(secs);
            }
            continue;
        }
        if let Some(summary) = raw.strip_prefix("summary ") {
            subject = summary.to_string();
            continue;
        }
        if raw.starts_with("filename ")
            || raw.starts_with("previous ")
            || raw.starts_with("author-mail ")
            || raw.starts_with("author-tz ")
            || raw.starts_with("committer ")
            || raw.starts_with("committer-mail ")
            || raw.starts_with("committer-time ")
            || raw.starts_with("committer-tz ")
            || raw.starts_with("boundary")
        {
            continue;
        }
        // Header: <40-hex> <orig> <final> [<num>]
        let mut parts = raw.split_whitespace();
        if let Some(candidate) = parts.next()
            && candidate.len() >= 7
            && candidate.chars().all(|c| c.is_ascii_hexdigit())
        {
            hash = candidate.to_string();
            let _orig = parts.next();
            if let Some(final_line) = parts.next()
                && let Ok(n) = final_line.parse::<u32>()
            {
                line_no = n;
            }
        }
    }
    let hit_cap = lines.len() >= 4000;
    Blame {
        path: path.to_string(),
        rev: rev.map(str::to_string),
        lines,
        truncated: truncated || hit_cap,
    }
}

fn chrono_like(secs: i64) -> String {
    // Keep ISO-ish UTC without pulling chrono as a dependency.
    let days = secs.div_euclid(86_400);
    let tod = secs.rem_euclid(86_400) as u32;
    let (y, m, d) = civil_from_days(days);
    let hh = tod / 3600;
    let mm = (tod % 3600) / 60;
    let ss = tod % 60;
    format!("{y:04}-{m:02}-{d:02}T{hh:02}:{mm:02}:{ss:02}Z")
}

fn civil_from_days(days: i64) -> (i32, u32, u32) {
    // Howard Hinnant civil_from_days, days since 1970-01-01.
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u32;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64 + era * 400) as i32;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    (y, m, d)
}

fn days_from_civil(y: i32, m: u32, d: u32) -> i64 {
    // Howard Hinnant days_from_civil.
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u32;
    let doy = (153 * if m > 2 { m - 3 } else { m + 9 } + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    (era as i64) * 146_097 + doe as i64 - 719_468
}

fn chrono_today() -> String {
    let secs = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let (y, m, d) = civil_from_days(secs.div_euclid(86_400));
    format!("{y:04}-{m:02}-{d:02}")
}

fn parse_ymd(date: &str) -> Option<(i32, u32, u32)> {
    let mut parts = date.split('-');
    let y = parts.next()?.parse().ok()?;
    let m = parts.next()?.parse().ok()?;
    let d = parts.next()?.parse().ok()?;
    Some((y, m, d))
}

fn days_before(date: &str, n: i64) -> String {
    let Some((y, m, d)) = parse_ymd(date) else {
        return date.to_string();
    };
    let (y, m, d) = civil_from_days(days_from_civil(y, m, d) - n);
    format!("{y:04}-{m:02}-{d:02}")
}

fn next_day(date: &str) -> String {
    let Some((y, m, d)) = parse_ymd(date) else {
        return date.to_string();
    };
    let (y, m, d) = civil_from_days(days_from_civil(y, m, d) + 1);
    format!("{y:04}-{m:02}-{d:02}")
}

#[cfg(test)]
fn parse_blame_fixture() -> Blame {
    let sample = "\
aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa 1 1 1
author Ada
author-time 1700000000
summary first line
\tone
bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb 2 2 1
author Beau
author-time 1700001000
summary second line
\ttwo
";
    parse_blame("a.txt", Some("HEAD"), sample, false)
}

fn resolve_git_dir(workdir: &Path) -> Result<PathBuf> {
    let dot = workdir.join(".git");
    if dot.is_dir() {
        return Ok(dot);
    }
    if dot.is_file() {
        let text = fs::read_to_string(&dot).map_err(|err| {
            Error::msg(format!(
                "Could not read gitfile at {}:\n{err}",
                dot.display()
            ))
        })?;
        for line in text.lines() {
            let line = line.trim();
            let Some(rest) = line
                .strip_prefix("gitdir:")
                .or_else(|| line.strip_prefix("gitdir: "))
            else {
                continue;
            };
            let raw = rest.trim();
            let path = PathBuf::from(raw);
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

fn file_stamp(path: &Path) -> String {
    match fs::metadata(path) {
        Ok(meta) => {
            let modified = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(SystemTime::UNIX_EPOCH).ok())
                .map(|d| d.as_millis())
                .unwrap_or(0);
            format!("{}:{}", modified, meta.len())
        }
        Err(_) => "0".into(),
    }
}

fn dir_stamp(path: &Path) -> String {
    let Ok(entries) = fs::read_dir(path) else {
        return "0".into();
    };
    let mut newest = 0u128;
    let mut count = 0u32;
    for entry in entries.flatten() {
        count += 1;
        if let Ok(meta) = entry.metadata()
            && let Ok(modified) = meta.modified()
            && let Ok(since) = modified.duration_since(SystemTime::UNIX_EPOCH)
        {
            newest = newest.max(since.as_millis());
        }
    }
    format!("{count}:{newest}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;

    #[test]
    fn parses_status_sample() {
        let raw = "MM a.txt\0R  sub/b2.txt\0sub/b.txt\0?? sub/nested/\0";
        let status = parse_porcelain(raw);
        assert_eq!(status.files.len(), 3);
        let modified = status
            .files
            .iter()
            .find(|file| file.path == "a.txt")
            .unwrap();
        assert!(modified.staged && modified.unstaged);
        let renamed = status
            .files
            .iter()
            .find(|file| file.path == "sub/b2.txt")
            .unwrap();
        assert_eq!(renamed.old_path.as_deref(), Some("sub/b.txt"));
        assert_eq!(renamed.status, "R");
        let untracked = status
            .files
            .iter()
            .find(|file| file.path == "sub/nested/")
            .unwrap();
        assert!(untracked.untracked);
    }

    #[test]
    fn reads_a_repository() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        std::fs::write(repo.path.join("a.txt"), "one\ntwo\n").unwrap();
        let root = repo.root();
        let status = status(&root).unwrap();
        assert!(
            status
                .files
                .iter()
                .any(|file| file.path == "a.txt" && file.unstaged)
        );
        let summary = summary(&root).unwrap();
        assert_eq!(summary.branch.as_deref(), Some("main"));
        assert!(summary.dirty);
        let commits = log_commits(&root, 10, true, "").unwrap();
        assert_eq!(commits.len(), 1);
        assert_eq!(commits[0].subject, "first");
        assert_eq!(commits[0].graph.lane, 0);
        assert!(commits[0].refs.iter().any(|chip| chip.kind == "head"));
        let diff = diff(&root, None, Some("a.txt"), false).unwrap();
        assert_eq!(diff.files[0].path, "a.txt");
        assert!(diff.files[0].additions >= 1);
        let files = list_files(&root, "a.t", 50).unwrap();
        assert_eq!(files.shown, vec!["a.txt".to_string()]);
    }

    #[test]
    fn discover_rejects_a_plain_folder() {
        let dir = std::env::temp_dir().join(format!(
            "trellis-nongit-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let err = discover(&dir.display().to_string()).unwrap_err();
        assert!(
            err.message.contains("not a Git repository"),
            "unexpected message: {}",
            err.message
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn lists_tree_entries() {
        let repo = TestRepo::new();
        std::fs::create_dir_all(repo.path.join("src")).unwrap();
        std::fs::write(repo.path.join("src/a.txt"), "a\n").unwrap();
        std::fs::write(repo.path.join("README.md"), "hi\n").unwrap();
        repo.commit_all("tree");
        let root = list_tree(&repo.root(), "").unwrap();
        assert!(root.iter().any(|e| e.name == "src" && e.kind == "dir"));
        assert!(
            root.iter()
                .any(|e| e.name == "README.md" && e.kind == "file")
        );
        let nested = list_tree(&repo.root(), "src").unwrap();
        assert_eq!(nested.len(), 1);
        assert_eq!(nested[0].path, "src/a.txt");
    }

    #[test]
    fn parses_worktree_porcelain() {
        let sample = "\
worktree /tmp/main
HEAD aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
branch refs/heads/main

worktree /tmp/feature
HEAD bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
detached
";
        let trees = parse_worktrees(sample, "/tmp/main");
        assert_eq!(trees.len(), 2);
        assert!(trees[0].current);
        assert_eq!(trees[0].branch.as_deref(), Some("main"));
        assert!(trees[1].branch.is_none());
        assert_eq!(trees[1].short, "bbbbbbb");
    }

    #[test]
    fn parses_blame_porcelain() {
        let blame = parse_blame_fixture();
        assert_eq!(blame.lines.len(), 2);
        assert_eq!(blame.lines[0].text, "one");
        assert_eq!(blame.lines[0].author, "Ada");
        assert_eq!(blame.lines[0].short, "aaaaaaa");
        assert_eq!(blame.lines[1].author, "Beau");
        assert_eq!(blame.lines[1].line, 2);
    }

    #[test]
    fn blames_a_tracked_file() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "alpha\nbeta\n").unwrap();
        repo.commit_all("seed");
        let blame = blame(&repo.root(), "a.txt", Some("HEAD")).unwrap();
        assert_eq!(blame.lines.len(), 2);
        assert_eq!(blame.lines[0].text, "alpha");
        assert!(!blame.lines[0].hash.is_empty());
        assert_eq!(blame.lines[0].author, "Trellis Test");
    }

    #[test]
    fn watch_stamp_moves_when_the_worktree_changes() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let root = repo.root();
        let clean = watch_stamp(&root).unwrap().token;
        assert!(!clean.is_empty());
        std::fs::write(repo.path.join("a.txt"), "one\ntwo\n").unwrap();
        let dirty = watch_stamp(&root).unwrap().token;
        assert_ne!(clean, dirty);
        repo.git(&["add", "a.txt"]);
        let staged = watch_stamp(&root).unwrap().token;
        assert_ne!(dirty, staged);
        std::fs::create_dir_all(repo.path.join("new-dir")).unwrap();
        std::fs::write(repo.path.join("new-dir/x.txt"), "x\n").unwrap();
        let with_untracked = watch_stamp(&root).unwrap().token;
        assert_ne!(staged, with_untracked);
    }

    #[test]
    fn branches_and_tags_parse_for_each_ref_separators() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        repo.git(&["branch", "topic"]);
        repo.git(&["tag", "v1.0"]);
        let root = repo.root();
        let branches = branches(&root).unwrap();
        assert!(
            branches
                .iter()
                .any(|b| b.name == "main" && b.current && !b.is_remote),
            "expected current main: {branches:?}"
        );
        assert!(
            branches.iter().any(|b| b.name == "topic" && !b.is_remote),
            "expected topic branch: {branches:?}"
        );
        let tags = tags(&root).unwrap();
        assert_eq!(tags.len(), 1);
        assert_eq!(tags[0].name, "v1.0");
        assert!(!tags[0].hash.is_empty());
        let stats = repo_stats(&root).unwrap();
        assert!(stats.commits >= 1);
        assert_eq!(stats.branches, 2);
        assert_eq!(stats.tags, 1);
        assert!(stats.contributors >= 1);
        let heat = commit_heatmap(&root, 1).unwrap();
        assert!(!heat.days.is_empty());
        assert_eq!(heat.years, 1);
        assert!(heat.days.iter().any(|d| d.count > 0));
        let on_day = heat.days.iter().find(|d| d.count > 0).unwrap();
        let day_commits = commits_on_day(&root, &on_day.date, 10).unwrap();
        assert!(!day_commits.is_empty());
        assert!(!day_commits[0].subject.is_empty());
        let multi = commit_heatmap(&root, 3).unwrap();
        assert_eq!(multi.years, 3);
        assert!(multi.days.len() > heat.days.len());
    }

    #[test]
    fn graph_shows_a_merge() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "base\n").unwrap();
        repo.commit_all("base");
        repo.git(&["switch", "-c", "feature"]);
        std::fs::write(repo.path.join("b.txt"), "side\n").unwrap();
        repo.commit_all("feature work");
        repo.git(&["switch", "main"]);
        repo.git(&["merge", "--no-ff", "feature", "-m", "merge feature"]);
        let commits = log_commits(&repo.root(), 20, true, "").unwrap();
        let merge = commits
            .iter()
            .find(|commit| commit.subject == "merge feature")
            .unwrap();
        assert_eq!(merge.parents.len(), 2);
        assert_eq!(merge.graph.forks.len(), 1);
        let feature = commits
            .iter()
            .find(|commit| commit.subject == "feature work")
            .unwrap();
        assert_ne!(feature.graph.lane, merge.graph.lane);
    }

    #[test]
    fn diverged_branches_open_lanes_with_all_refs() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "base\n").unwrap();
        repo.commit_all("base");
        repo.git(&["switch", "-c", "feature"]);
        std::fs::write(repo.path.join("b.txt"), "side\n").unwrap();
        repo.commit_all("feature work");
        repo.git(&["switch", "main"]);
        std::fs::write(repo.path.join("c.txt"), "main side\n").unwrap();
        repo.commit_all("main work");

        let only_main = log_commits(&repo.root(), 20, false, "").unwrap();
        assert!(
            only_main
                .iter()
                .all(|c| c.graph.columns <= 1 || c.graph.lane == 0),
            "this-branch log should stay linear: {:?}",
            only_main
                .iter()
                .map(|c| (c.subject.as_str(), c.graph.lane, c.graph.columns))
                .collect::<Vec<_>>()
        );
        assert!(
            only_main.iter().all(|c| c.subject != "feature work"),
            "this-branch must not list the other branch tip"
        );

        let all = log_commits(&repo.root(), 20, true, "").unwrap();
        let lanes: std::collections::BTreeSet<_> = all.iter().map(|c| c.graph.lane).collect();
        assert!(
            lanes.len() >= 2,
            "all-refs log should use multiple lanes, got {:?} from {:?}",
            lanes,
            all.iter()
                .map(|c| (
                    c.subject.as_str(),
                    c.graph.lane,
                    c.graph.columns,
                    c.graph.forks.len()
                ))
                .collect::<Vec<_>>()
        );
        assert!(all.iter().any(|c| c.subject == "feature work"));
        assert!(all.iter().any(|c| c.subject == "main work"));
    }

    #[test]
    fn file_history_follows_a_rename() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("old.txt"), "one\n").unwrap();
        std::fs::write(repo.path.join("other.txt"), "x\n").unwrap();
        repo.commit_all("add old");
        std::fs::write(repo.path.join("other.txt"), "y\n").unwrap();
        repo.commit_all("touch other");
        repo.git(&["mv", "old.txt", "new.txt"]);
        repo.commit_all("rename");
        std::fs::write(repo.path.join("new.txt"), "one\ntwo\n").unwrap();
        repo.commit_all("edit new");

        let filter = LogFilter {
            path: "new.txt".into(),
            ..LogFilter::default()
        };
        let hits = log_search(&repo.root(), 50, false, &filter).unwrap();
        let subjects: Vec<&str> = hits.iter().map(|c| c.subject.as_str()).collect();
        assert_eq!(subjects, vec!["edit new", "rename", "add old"]);
    }

    #[test]
    fn pickaxe_finds_commits_that_add_or_remove_text() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.rs"), "fn main() {}\n").unwrap();
        repo.commit_all("start");
        std::fs::write(repo.path.join("a.rs"), "fn main() { needle(); }\n").unwrap();
        repo.commit_all("call it");
        std::fs::write(repo.path.join("b.txt"), "unrelated\n").unwrap();
        repo.commit_all("unrelated");
        std::fs::write(repo.path.join("a.rs"), "fn main() {}\n").unwrap();
        repo.commit_all("drop it");

        let filter = LogFilter {
            pickaxe: "needle()".into(),
            ..LogFilter::default()
        };
        let hits = log_search(&repo.root(), 50, true, &filter).unwrap();
        let subjects: Vec<&str> = hits.iter().map(|c| c.subject.as_str()).collect();
        assert_eq!(subjects, vec!["drop it", "call it"]);

        // Text that looks like an option is still searched for, not parsed.
        let dashed = LogFilter {
            pickaxe: "--all".into(),
            ..LogFilter::default()
        };
        assert!(
            log_search(&repo.root(), 50, true, &dashed)
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn file_history_rejects_paths_outside_the_repository() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("first");
        let filter = LogFilter {
            path: "../escape.txt".into(),
            ..LogFilter::default()
        };
        assert!(log_search(&repo.root(), 50, true, &filter).is_err());
    }

    /// main and two feature branches merged back, so pages cross merges.
    fn branchy_repo() -> TestRepo {
        let repo = TestRepo::new();
        for n in 0..6 {
            std::fs::write(repo.path.join("main.txt"), format!("{n}\n")).unwrap();
            repo.commit_all(&format!("main {n}"));
            if n == 1 || n == 3 {
                let branch = format!("feature-{n}");
                repo.git(&["switch", "-q", "-c", &branch]);
                for m in 0..3 {
                    std::fs::write(repo.path.join(format!("{branch}.txt")), format!("{m}\n"))
                        .unwrap();
                    repo.commit_all(&format!("{branch} {m}"));
                }
                repo.git(&["switch", "-q", "main"]);
                repo.git(&[
                    "merge",
                    "-q",
                    "--no-ff",
                    "-m",
                    &format!("merge {branch}"),
                    &branch,
                ]);
            }
        }
        repo.git(&["switch", "-q", "-c", "open-branch"]);
        std::fs::write(repo.path.join("open.txt"), "x\n").unwrap();
        repo.commit_all("unmerged work");
        repo.git(&["switch", "-q", "main"]);
        repo
    }

    fn all_pages(root: &str, size: u64) -> Vec<CommitRow> {
        let mut rows = Vec::new();
        let first = log_page(root, true, None, 0, size, None).unwrap();
        let tips = first.tips.clone();
        let mut state = first.state.clone();
        let mut more = first.more;
        rows.extend(first.commits);
        while more {
            let page = log_page(
                root,
                true,
                Some(tips.clone()),
                rows.len() as u64,
                size,
                Some(state),
            )
            .unwrap();
            more = page.more;
            state = page.state;
            rows.extend(page.commits);
        }
        rows
    }

    #[test]
    fn history_pages_join_into_the_same_graph() {
        let repo = branchy_repo();
        let root = repo.root();
        let whole = log_page(&root, true, None, 0, 1_000, None).unwrap();
        assert!(!whole.more);
        assert!(
            whole.commits.iter().any(|c| c.graph.lane >= 1),
            "fixture should branch"
        );
        for size in [1, 2, 5] {
            let paged = all_pages(&root, size);
            let hashes =
                |rows: &[CommitRow]| rows.iter().map(|c| c.hash.clone()).collect::<Vec<_>>();
            assert_eq!(hashes(&paged), hashes(&whole.commits), "page size {size}");
            for (a, b) in whole.commits.iter().zip(&paged) {
                assert_eq!(
                    a.graph.lane, b.graph.lane,
                    "{} at page size {size}",
                    a.subject
                );
                assert_eq!(
                    a.graph.forks, b.graph.forks,
                    "{} at page size {size}",
                    a.subject
                );
            }
        }
    }

    #[test]
    fn pinned_tips_keep_pages_consistent_after_a_new_commit() {
        let repo = branchy_repo();
        let root = repo.root();
        let first = log_page(&root, true, None, 0, 4, None).unwrap();
        let expected: Vec<String> = log_page(&root, true, None, 0, 1_000, None)
            .unwrap()
            .commits
            .into_iter()
            .map(|c| c.hash)
            .collect();

        // History moves while the user is scrolling.
        std::fs::write(repo.path.join("late.txt"), "late\n").unwrap();
        repo.commit_all("late commit");
        let fresh = log_page(&root, true, None, 0, 4, None).unwrap();
        assert_ne!(fresh.refs_key, first.refs_key, "the UI must see refs moved");

        let rest = log_page(
            &root,
            true,
            Some(first.tips.clone()),
            4,
            1_000,
            Some(first.state.clone()),
        )
        .unwrap();
        let joined: Vec<String> = first
            .commits
            .iter()
            .chain(&rest.commits)
            .map(|c| c.hash.clone())
            .collect();
        assert_eq!(joined, expected, "pinned pages must not shift or repeat");
    }

    #[test]
    fn log_page_refuses_tips_that_are_not_commit_ids() {
        let repo = branchy_repo();
        let tips = Some(vec!["--all".to_string()]);
        assert!(log_page(&repo.root(), true, tips, 0, 10, None).is_err());
    }
}
