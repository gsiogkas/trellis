//! Git operations for Trellis.
//!
//! Reads and writes go through the system `git` binary so hooks, signing,
//! credential helpers, and SSH behave the same way they do in a terminal.
//! Callers use [`rpc`] from the desktop shell or the local HTTP server.

mod askpass;
mod assist;
mod bisect;
mod diffparse;
mod engine;
mod error;
mod files;
mod forge;
mod gitcmd;
mod graph;
mod lfs;
mod libgit_exec;
mod model;
mod read;
mod rebase;
mod recent;
mod rpc;
mod shell;
mod sparse;
mod submodules;
mod trust;
mod watch;
mod write;

#[cfg(test)]
mod testutil;

pub use askpass::{
    Auth, run_if_helper as run_askpass_helper_if_requested, set_helper as set_askpass_helper,
};
pub use assist::{assist, providers, read_settings, write_settings};
pub use bisect::{
    bad as bisect_bad, good as bisect_good, reset as bisect_reset, skip as bisect_skip,
    start as bisect_start, state as bisect_state,
};
pub use engine::{choose as choose_git_engine, status as git_engine_status, system_git_available};
pub use error::{Error, Result};
pub use files::{image_diff, read_text_file, write_text_file};
pub use forge::{create_pr, list_prs, status as forge_status};
pub use graph::GraphState;
pub use lfs::{
    lock as lfs_lock, pull as lfs_pull, push as lfs_push, status as lfs_status, track as lfs_track,
    unlock as lfs_unlock, untrack as lfs_untrack,
};
pub use model::*;
pub use read::{LOG_PAGE_MAX, LogFilter, log_page};
pub use read::{
    blame, branches, commit_files, commit_heatmap, commits_on_day, diff, diff_range, discover,
    list_files, list_tree, log_commits, log_search, range_files, reflog, remotes, repo_stats,
    stashes, status, summary, tags, watch_stamp, watch_wait, workspace, worktrees,
};
pub use rebase::{
    abort as rebase_abort, commits as rebase_commits, cont as rebase_continue, skip as rebase_skip,
    start as rebase_start, state as rebase_state,
};
pub use recent::{recent_repos, remember};
pub use rpc::rpc;
pub use shell::{open_path, open_with, run_in_repo};
pub use sparse::{
    disable as sparse_disable, init as sparse_init, set_patterns as sparse_set,
    status as sparse_status,
};
pub use submodules::{status as submodule_status, update as submodule_update};
pub use trust::{TrustReport, TrustRisk, check as trust_check, trust as trust_repo};
pub use write::{
    add_worktree, cherry_pick, cherry_pick_abort, cherry_pick_continue, clone_repo, commit,
    conflict_resolve, conflict_sides, conflict_take, containing_branch, create_branch, create_tag,
    delete_branch, delete_tag, detach, discard, fetch, identity, init_repo, merge, merge_abort,
    merge_continue, pull, push, remove_worktree, rename_branch, reset_to, restore_from_rev,
    revert_commit, set_identity, squash_last, stage, stage_all, stage_hunk, stage_lines,
    stash_apply, stash_drop, stash_pop, stash_push, switch_branch, undo_last_commit, unstage,
    unstage_all,
};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
