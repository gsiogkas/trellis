use serde::Deserialize;
use serde_json::{Value, json};

use crate::error::{Error, Result};
use crate::model::AssistSettings;
use crate::model::RebaseStep;
use crate::{
    VERSION, assist, bisect, engine, files, forge, lfs, read, rebase, recent, shell, sparse,
    submodules, trust, write,
};

#[derive(Deserialize)]
struct Empty {}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PathArgs {
    path: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RepoArgs {
    repo: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WatchWaitArgs {
    repo: String,
    #[serde(default = "watch_timeout_default")]
    timeout_ms: u64,
}

fn watch_timeout_default() -> u64 {
    5_000
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct HeatmapArgs {
    repo: String,
    #[serde(default = "heatmap_years_default")]
    years: u32,
}

fn heatmap_years_default() -> u32 {
    1
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DayCommitsArgs {
    repo: String,
    date: String,
    #[serde(default)]
    limit: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LogArgs {
    repo: String,
    #[serde(default)]
    limit: u64,
    #[serde(default = "yes")]
    all: bool,
    #[serde(default)]
    grep: String,
    /// Code search: commits that add or remove this text.
    #[serde(default)]
    pickaxe: String,
    /// File history (follows renames).
    #[serde(default)]
    path: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceArgs {
    repo: String,
    #[serde(default)]
    limit: u64,
    #[serde(default = "yes")]
    all: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DiffArgs {
    repo: String,
    #[serde(default)]
    rev: Option<String>,
    #[serde(default)]
    path: Option<String>,
    #[serde(default)]
    staged: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DiffRangeArgs {
    repo: String,
    base: String,
    tip: String,
    #[serde(default)]
    path: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RangeFilesArgs {
    repo: String,
    base: String,
    tip: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RenameBranchArgs {
    repo: String,
    old_name: String,
    new_name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RestoreRevArgs {
    repo: String,
    rev: String,
    paths: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BlameArgs {
    repo: String,
    path: String,
    #[serde(default)]
    rev: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WriteFileArgs {
    repo: String,
    path: String,
    text: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ShellArgs {
    repo: String,
    command: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RebaseStartArgs {
    repo: String,
    onto: String,
    steps: Vec<RebaseStep>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BisectStartArgs {
    repo: String,
    bad: String,
    good: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BisectMarkArgs {
    repo: String,
    #[serde(default)]
    rev: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SubmoduleUpdateArgs {
    repo: String,
    #[serde(default)]
    path: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LfsTrackArgs {
    repo: String,
    pattern: String,
    #[serde(default)]
    lockable: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LfsPatternArgs {
    repo: String,
    pattern: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LfsPathArgs {
    repo: String,
    path: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LfsUnlockArgs {
    repo: String,
    path: String,
    #[serde(default)]
    force: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorktreeAddArgs {
    repo: String,
    path: String,
    #[serde(default)]
    branch: Option<String>,
    #[serde(default)]
    create_branch: bool,
    #[serde(default)]
    rev: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorktreeRemoveArgs {
    repo: String,
    path: String,
    #[serde(default)]
    force: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RevArgs {
    repo: String,
    rev: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LimitArgs {
    repo: String,
    #[serde(default)]
    limit: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FilesArgs {
    repo: String,
    #[serde(default)]
    query: String,
    #[serde(default)]
    limit: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PathsArgs {
    repo: String,
    paths: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct HunkArgs {
    repo: String,
    path: String,
    hunk_index: usize,
    #[serde(default)]
    staged: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LinesArgs {
    repo: String,
    path: String,
    hunk_index: usize,
    line_indices: Vec<usize>,
    #[serde(default)]
    staged: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CommitArgs {
    repo: String,
    message: String,
    #[serde(default)]
    amend: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BranchArgs {
    repo: String,
    name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateBranchArgs {
    repo: String,
    name: String,
    #[serde(default)]
    from: Option<String>,
    #[serde(default = "yes")]
    checkout: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResetArgs {
    repo: String,
    rev: String,
    mode: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeleteBranchArgs {
    repo: String,
    name: String,
    #[serde(default)]
    force: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FetchArgs {
    repo: String,
    #[serde(default)]
    remote: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PullArgs {
    repo: String,
    #[serde(default)]
    mode: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PushArgs {
    repo: String,
    #[serde(default)]
    set_upstream: bool,
    #[serde(default)]
    force: bool,
    #[serde(default)]
    force_with_lease: bool,
    #[serde(default)]
    tags: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConflictResolveArgs {
    repo: String,
    path: String,
    text: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct IdentityArgs {
    repo: String,
    name: String,
    email: String,
    #[serde(default)]
    local: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StashArgs {
    repo: String,
    #[serde(default)]
    message: Option<String>,
    #[serde(default)]
    include_untracked: bool,
    #[serde(default)]
    paths: Option<Vec<String>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StashIndexArgs {
    repo: String,
    #[serde(default)]
    index: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TagArgs {
    repo: String,
    name: String,
    #[serde(default)]
    message: Option<String>,
    #[serde(default)]
    rev: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CloneArgs {
    url: String,
    dest: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConflictArgs {
    repo: String,
    path: String,
    #[serde(default)]
    side: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RepoPathArgs {
    repo: String,
    path: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AssistArgs {
    repo: String,
    kind: String,
    #[serde(default)]
    staged_only: bool,
    #[serde(default)]
    provider: Option<String>,
}

fn yes() -> bool {
    true
}

fn default_pr_limit() -> u64 {
    20
}

pub fn rpc(cmd: &str, mut args: Value) -> std::result::Result<Value, String> {
    // Any call may carry `auth` (typed after a failed login); it applies to the
    // Git processes this call starts and is never passed to the command itself.
    let auth = match args.as_object_mut().and_then(|map| map.remove("auth")) {
        Some(Value::Null) | None => None,
        Some(value) => Some(
            serde_json::from_value::<crate::askpass::Auth>(value)
                .map_err(|err| format!("Bad credentials: {err}"))?,
        ),
    };
    crate::askpass::with_auth(auth, || dispatch(cmd, args)).map_err(|err| err.message)
}

fn dispatch(cmd: &str, args: Value) -> Result<Value> {
    let value = match cmd {
        "version" => {
            let _: Empty = decode(args)?;
            json!({ "name": "Trellis", "version": VERSION })
        }
        "gitEngine" => {
            let _: Empty = decode(args)?;
            json!(engine::status())
        }
        "chooseGitEngine" => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct ChooseArgs {
                backend: String,
            }
            let args = decode::<ChooseArgs>(args)?;
            json!(engine::choose(&args.backend)?)
        }
        "forgeStatus" => {
            let _: Empty = decode(args)?;
            json!(forge::status())
        }
        "listPrs" => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct PrListArgs {
                repo: String,
                #[serde(default = "default_pr_limit")]
                limit: u64,
            }
            let args = decode::<PrListArgs>(args)?;
            json!(forge::list_prs(&args.repo, args.limit)?)
        }
        "createPr" => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct CreatePrArgs {
                repo: String,
                title: String,
                #[serde(default)]
                body: String,
                #[serde(default)]
                base: String,
                #[serde(default)]
                draft: bool,
            }
            let args = decode::<CreatePrArgs>(args)?;
            json!(forge::create_pr(
                &args.repo,
                &args.title,
                &args.body,
                &args.base,
                args.draft
            )?)
        }
        "prChecks" => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct PrChecksArgs {
                repo: String,
                number: u64,
            }
            let args = decode::<PrChecksArgs>(args)?;
            json!(forge::pr_checks(&args.repo, args.number)?)
        }
        "sparseStatus" => json!(sparse::status(&decode::<RepoArgs>(args)?.repo)?),
        "sparseInit" => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct SparseInitArgs {
                repo: String,
                #[serde(default = "yes")]
                cone: bool,
            }
            let args = decode::<SparseInitArgs>(args)?;
            json!(sparse::init(&args.repo, args.cone)?)
        }
        "sparseSet" => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct SparseSetArgs {
                repo: String,
                patterns: Vec<String>,
            }
            let args = decode::<SparseSetArgs>(args)?;
            json!(sparse::set_patterns(&args.repo, &args.patterns)?)
        }
        "sparseDisable" => json!(sparse::disable(&decode::<RepoArgs>(args)?.repo)?),
        "setSigning" => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct SignArgs {
                repo: String,
                enabled: bool,
                #[serde(default)]
                format: String,
            }
            let args = decode::<SignArgs>(args)?;
            json!(write::set_signing(&args.repo, args.enabled, &args.format)?)
        }
        "discover" => json!(read::discover(&decode::<PathArgs>(args)?.path)?),
        "remember" => json!(recent::remember(&decode::<PathArgs>(args)?.path)?),
        "recent" => {
            let _: Empty = decode(args)?;
            json!(recent::recent_repos()?)
        }
        "repoTrust" => json!(trust::check(&decode::<RepoArgs>(args)?.repo)?),
        "trustRepo" => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct TrustArgs {
                repo: String,
                fingerprint: String,
            }
            let args = decode::<TrustArgs>(args)?;
            json!(trust::trust(&args.repo, &args.fingerprint)?)
        }
        "summary" => json!(read::summary(&decode::<RepoArgs>(args)?.repo)?),
        "status" => json!(read::status(&decode::<RepoArgs>(args)?.repo)?),
        "log" => {
            let args = decode::<LogArgs>(args)?;
            let filter = read::LogFilter {
                grep: args.grep,
                pickaxe: args.pickaxe,
                path: args.path,
            };
            json!(read::log_search(&args.repo, args.limit, args.all, &filter)?)
        }
        "logPage" => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct LogPageArgs {
                repo: String,
                #[serde(default = "yes")]
                all: bool,
                #[serde(default)]
                tips: Option<Vec<String>>,
                #[serde(default)]
                skip: u64,
                #[serde(default)]
                limit: u64,
                #[serde(default)]
                state: Option<crate::graph::GraphState>,
            }
            let args = decode::<LogPageArgs>(args)?;
            json!(read::log_page(
                &args.repo, args.all, args.tips, args.skip, args.limit, args.state
            )?)
        }
        "workspace" => {
            let args = decode::<WorkspaceArgs>(args)?;
            json!(read::workspace(&args.repo, args.limit, args.all)?)
        }
        "branches" => json!(read::branches(&decode::<RepoArgs>(args)?.repo)?),
        "tags" => json!(read::tags(&decode::<RepoArgs>(args)?.repo)?),
        "repoStats" => json!(read::repo_stats(&decode::<RepoArgs>(args)?.repo)?),
        "commitHeatmap" => {
            let args = decode::<HeatmapArgs>(args)?;
            json!(read::commit_heatmap(&args.repo, args.years)?)
        }
        "commitsOnDay" => {
            let args = decode::<DayCommitsArgs>(args)?;
            json!(read::commits_on_day(&args.repo, &args.date, args.limit)?)
        }
        "remotes" => json!(read::remotes(&decode::<RepoArgs>(args)?.repo)?),
        "stashes" => json!(read::stashes(&decode::<RepoArgs>(args)?.repo)?),
        "reflog" => {
            let args = decode::<LimitArgs>(args)?;
            json!(read::reflog(&args.repo, args.limit)?)
        }
        "diff" => {
            let args = decode::<DiffArgs>(args)?;
            json!(read::diff(
                &args.repo,
                args.rev.as_deref(),
                args.path.as_deref(),
                args.staged
            )?)
        }
        "diffRange" => {
            let args = decode::<DiffRangeArgs>(args)?;
            json!(read::diff_range(
                &args.repo,
                &args.base,
                &args.tip,
                args.path.as_deref()
            )?)
        }
        "commitFiles" => {
            let args = decode::<RevArgs>(args)?;
            json!(read::commit_files(&args.repo, &args.rev)?)
        }
        "rangeFiles" => {
            let args = decode::<RangeFilesArgs>(args)?;
            json!(read::range_files(&args.repo, &args.base, &args.tip)?)
        }
        "listFiles" => {
            let args = decode::<FilesArgs>(args)?;
            json!(read::list_files(&args.repo, &args.query, args.limit)?)
        }
        "listTree" => {
            let args = decode::<BlameArgs>(args)?;
            json!(read::list_tree(&args.repo, &args.path)?)
        }
        "readFile" => {
            let args = decode::<BlameArgs>(args)?;
            json!(files::read_text_file(&args.repo, &args.path)?)
        }
        "imageDiff" => {
            let args = decode::<DiffArgs>(args)?;
            let path = args
                .path
                .ok_or_else(|| Error::msg("path is required for imageDiff"))?;
            json!(files::image_diff(
                &args.repo,
                &path,
                args.rev.as_deref(),
                args.staged
            )?)
        }
        "lfsStatus" => json!(lfs::status(&decode::<RepoArgs>(args)?.repo)?),
        "lfsPull" => {
            let args = decode::<RepoArgs>(args)?;
            json!(lfs::pull(&args.repo)?)
        }
        "lfsPush" => {
            let args = decode::<RepoArgs>(args)?;
            json!(lfs::push(&args.repo)?)
        }
        "lfsTrack" => {
            let args = decode::<LfsTrackArgs>(args)?;
            json!(lfs::track(&args.repo, &args.pattern, args.lockable)?)
        }
        "lfsUntrack" => {
            let args = decode::<LfsPatternArgs>(args)?;
            json!(lfs::untrack(&args.repo, &args.pattern)?)
        }
        "lfsLock" => {
            let args = decode::<LfsPathArgs>(args)?;
            json!(lfs::lock(&args.repo, &args.path)?)
        }
        "lfsUnlock" => {
            let args = decode::<LfsUnlockArgs>(args)?;
            json!(lfs::unlock(&args.repo, &args.path, args.force)?)
        }
        "runShell" => {
            let args = decode::<ShellArgs>(args)?;
            json!(shell::run_in_repo(&args.repo, &args.command)?)
        }
        "openPath" => {
            #[derive(Deserialize)]
            struct OpenPathArgs {
                path: String,
            }
            let args = decode::<OpenPathArgs>(args)?;
            json!(shell::open_path(&args.path)?)
        }
        "openWith" => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct OpenWithArgs {
                tool: String,
                path: String,
            }
            let args = decode::<OpenWithArgs>(args)?;
            json!(shell::open_with(&args.tool, &args.path)?)
        }
        "rebaseCommits" => {
            let args = decode::<RevArgs>(args)?;
            json!(rebase::commits(&args.repo, &args.rev)?)
        }
        "rebaseState" => json!(rebase::state(&decode::<RepoArgs>(args)?.repo)?),
        "rebaseStart" => {
            let args = decode::<RebaseStartArgs>(args)?;
            json!(rebase::start(&args.repo, &args.onto, &args.steps)?)
        }
        "rebaseContinue" => json!(rebase::cont(&decode::<RepoArgs>(args)?.repo)?),
        "rebaseAbort" => json!(rebase::abort(&decode::<RepoArgs>(args)?.repo)?),
        "rebaseSkip" => json!(rebase::skip(&decode::<RepoArgs>(args)?.repo)?),
        "bisectState" => json!(bisect::state(&decode::<RepoArgs>(args)?.repo)?),
        "bisectStart" => {
            let args = decode::<BisectStartArgs>(args)?;
            json!(bisect::start(&args.repo, &args.bad, &args.good)?)
        }
        "bisectGood" => {
            let args = decode::<BisectMarkArgs>(args)?;
            json!(bisect::good(&args.repo, args.rev.as_deref())?)
        }
        "bisectBad" => {
            let args = decode::<BisectMarkArgs>(args)?;
            json!(bisect::bad(&args.repo, args.rev.as_deref())?)
        }
        "bisectSkip" => {
            let args = decode::<BisectMarkArgs>(args)?;
            json!(bisect::skip(&args.repo, args.rev.as_deref())?)
        }
        "bisectReset" => json!(bisect::reset(&decode::<RepoArgs>(args)?.repo)?),
        "submoduleStatus" => json!(submodules::status(&decode::<RepoArgs>(args)?.repo)?),
        "submoduleUpdate" => {
            let args = decode::<SubmoduleUpdateArgs>(args)?;
            json!(submodules::update(&args.repo, args.path.as_deref())?)
        }
        "writeFile" => {
            let args = decode::<WriteFileArgs>(args)?;
            files::write_text_file(&args.repo, &args.path, &args.text)?;
            json!(null)
        }
        "watchStamp" => json!(read::watch_stamp(&decode::<RepoArgs>(args)?.repo)?),
        "watchWait" => {
            let args = decode::<WatchWaitArgs>(args)?;
            json!(read::watch_wait(&args.repo, args.timeout_ms)?)
        }
        "blame" => {
            let args = decode::<BlameArgs>(args)?;
            json!(read::blame(&args.repo, &args.path, args.rev.as_deref())?)
        }
        "worktrees" => json!(read::worktrees(&decode::<RepoArgs>(args)?.repo)?),
        "addWorktree" => {
            let args = decode::<WorktreeAddArgs>(args)?;
            json!(write::add_worktree(
                &args.repo,
                &args.path,
                args.branch.as_deref(),
                args.create_branch,
                args.rev.as_deref()
            )?)
        }
        "removeWorktree" => {
            let args = decode::<WorktreeRemoveArgs>(args)?;
            json!(write::remove_worktree(&args.repo, &args.path, args.force)?)
        }
        "stage" => {
            let args = decode::<PathsArgs>(args)?;
            write::stage(&args.repo, &args.paths)?;
            json!(null)
        }
        "unstage" => {
            let args = decode::<PathsArgs>(args)?;
            write::unstage(&args.repo, &args.paths)?;
            json!(null)
        }
        "stageAll" => {
            write::stage_all(&decode::<RepoArgs>(args)?.repo)?;
            json!(null)
        }
        "unstageAll" => {
            write::unstage_all(&decode::<RepoArgs>(args)?.repo)?;
            json!(null)
        }
        "stageHunk" => {
            let args = decode::<HunkArgs>(args)?;
            write::stage_hunk(&args.repo, &args.path, args.hunk_index, args.staged)?;
            json!(null)
        }
        "stageLines" => {
            let args = decode::<LinesArgs>(args)?;
            write::stage_lines(
                &args.repo,
                &args.path,
                args.hunk_index,
                &args.line_indices,
                args.staged,
            )?;
            json!(null)
        }
        "discard" => {
            let args = decode::<PathsArgs>(args)?;
            write::discard(&args.repo, &args.paths)?;
            json!(null)
        }
        "commit" => {
            let args = decode::<CommitArgs>(args)?;
            json!(write::commit(&args.repo, &args.message, args.amend)?)
        }
        "switchBranch" => {
            let args = decode::<BranchArgs>(args)?;
            write::switch_branch(&args.repo, &args.name)?;
            json!(null)
        }
        "createBranch" => {
            let args = decode::<CreateBranchArgs>(args)?;
            write::create_branch(&args.repo, &args.name, args.from.as_deref(), args.checkout)?;
            json!(null)
        }
        "deleteBranch" => {
            let args = decode::<DeleteBranchArgs>(args)?;
            write::delete_branch(&args.repo, &args.name, args.force)?;
            json!(null)
        }
        "renameBranch" => {
            let args = decode::<RenameBranchArgs>(args)?;
            write::rename_branch(&args.repo, &args.old_name, &args.new_name)?;
            json!(null)
        }
        "restoreFromRev" => {
            let args = decode::<RestoreRevArgs>(args)?;
            write::restore_from_rev(&args.repo, &args.rev, &args.paths)?;
            json!(null)
        }
        "detach" => {
            let args = decode::<RevArgs>(args)?;
            write::detach(&args.repo, &args.rev)?;
            json!(null)
        }
        "fetch" => {
            let args = decode::<FetchArgs>(args)?;
            json!(write::fetch(&args.repo, args.remote.as_deref())?)
        }
        "pull" => {
            let args = decode::<PullArgs>(args)?;
            json!(write::pull(&args.repo, args.mode.as_deref())?)
        }
        "containingBranch" => {
            let args = decode::<RevArgs>(args)?;
            json!(write::containing_branch(&args.repo, &args.rev)?)
        }
        "push" => {
            let args = decode::<PushArgs>(args)?;
            json!(write::push(
                &args.repo,
                args.set_upstream,
                args.force,
                args.force_with_lease,
                args.tags
            )?)
        }
        "stashPush" => {
            let args = decode::<StashArgs>(args)?;
            json!(write::stash_push(
                &args.repo,
                args.message.as_deref(),
                args.include_untracked,
                args.paths.as_deref()
            )?)
        }
        "stashPop" => {
            let args = decode::<StashIndexArgs>(args)?;
            json!(write::stash_pop(&args.repo, args.index)?)
        }
        "stashApply" => {
            let args = decode::<StashIndexArgs>(args)?;
            json!(write::stash_apply(&args.repo, args.index)?)
        }
        "stashDrop" => {
            let args = decode::<StashIndexArgs>(args)?;
            json!(write::stash_drop(&args.repo, args.index)?)
        }
        "createTag" => {
            let args = decode::<TagArgs>(args)?;
            write::create_tag(
                &args.repo,
                &args.name,
                args.message.as_deref(),
                args.rev.as_deref(),
            )?;
            json!(null)
        }
        "deleteTag" => {
            let args = decode::<BranchArgs>(args)?;
            write::delete_tag(&args.repo, &args.name)?;
            json!(null)
        }
        "clone" => {
            let args = decode::<CloneArgs>(args)?;
            json!(write::clone_repo(&args.url, &args.dest)?)
        }
        "init" => json!(write::init_repo(&decode::<PathArgs>(args)?.path)?),
        "revert" => {
            let args = decode::<RevArgs>(args)?;
            json!(write::revert_commit(&args.repo, &args.rev)?)
        }
        "cherryPick" => {
            let args = decode::<RevArgs>(args)?;
            json!(write::cherry_pick(&args.repo, &args.rev)?)
        }
        "cherryPickAbort" => {
            json!(write::cherry_pick_abort(&decode::<RepoArgs>(args)?.repo)?)
        }
        "cherryPickContinue" => {
            json!(write::cherry_pick_continue(
                &decode::<RepoArgs>(args)?.repo
            )?)
        }
        "mergeAbort" => {
            json!(write::merge_abort(&decode::<RepoArgs>(args)?.repo)?)
        }
        "mergeContinue" => {
            json!(write::merge_continue(&decode::<RepoArgs>(args)?.repo)?)
        }
        "merge" => {
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct MergeArgs {
                repo: String,
                rev: String,
                #[serde(default)]
                ff_only: bool,
            }
            let args = decode::<MergeArgs>(args)?;
            json!(write::merge(&args.repo, &args.rev, args.ff_only)?)
        }
        "squashLast" => {
            json!(write::squash_last(&decode::<RepoArgs>(args)?.repo)?)
        }
        "undoLastCommit" => json!(write::undo_last_commit(&decode::<RepoArgs>(args)?.repo)?),
        "resetTo" => {
            let args = decode::<ResetArgs>(args)?;
            json!(write::reset_to(&args.repo, &args.rev, &args.mode)?)
        }
        "conflictTake" => {
            let args = decode::<ConflictArgs>(args)?;
            write::conflict_take(&args.repo, &args.path, &args.side)?;
            json!(null)
        }
        "conflictSides" => {
            let args = decode::<RepoPathArgs>(args)?;
            json!(write::conflict_sides(&args.repo, &args.path)?)
        }
        "conflictResolve" => {
            let args = decode::<ConflictResolveArgs>(args)?;
            write::conflict_resolve(&args.repo, &args.path, &args.text)?;
            json!(null)
        }
        "identity" => {
            let args = decode::<RepoArgs>(args)?;
            json!(write::identity(&args.repo)?)
        }
        "setIdentity" => {
            let args = decode::<IdentityArgs>(args)?;
            json!(write::set_identity(
                &args.repo,
                &args.name,
                &args.email,
                args.local
            )?)
        }
        "providers" => {
            let _: Empty = decode(args)?;
            json!(assist::providers())
        }
        "assistSettings" => {
            let _: Empty = decode(args)?;
            json!(assist::read_settings())
        }
        "saveAssistSettings" => json!(assist::write_settings(&decode::<AssistSettings>(args)?)?),
        "assist" => {
            let args = decode::<AssistArgs>(args)?;
            json!(assist::assist(
                &args.repo,
                &args.kind,
                args.staged_only,
                args.provider.as_deref()
            )?)
        }
        other => return Err(Error::msg(format!("unknown command: {other}"))),
    };
    Ok(value)
}

fn decode<T: for<'de> Deserialize<'de>>(args: Value) -> Result<T> {
    if args.is_null() {
        return Ok(serde_json::from_value(Value::Object(Default::default()))?);
    }
    Ok(serde_json::from_value(args)?)
}
