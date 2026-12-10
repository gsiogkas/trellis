# Architecture

Trellis is a desktop Git client. The interface is a SolidJS view. Git work happens in Rust. The **default** engine is the system `git` binary. An optional **libgit2** engine covers local workflows when Git is missing or the user chooses it in Settings.

```
SolidJS UI
   |  Tauri invoke("rpc")  or  POST /api/rpc
   v
trellis-core::rpc
   |  engine: system (default) | libgit
   +-- git --no-pager -C <repo> …
   +-- libgit2 (in-process; subset of operations)
```

## Crates

| Crate | Role |
| --- | --- |
| `trellis-core` | Status, history graph, diffs, and every write. Tested without a window. |
| `trellis-server` | HTTP adapter on `127.0.0.1:4737` for browser development. |
| `src-tauri` (`trellis`) | Desktop shell. One command, `rpc`, calls the same core. |

The UI never shells out. Both adapters send `{ cmd, args }` and get JSON back. Command names are the same in the desktop app and in the browser.

## Why system Git (default)

Reads and writes use `git` when the system engine is active. That keeps hooks, commit signing, SSH agents, credential helpers, and merge behavior aligned with the terminal.

**libgit** is optional and non-default: offered when `git` is not on PATH, or chosen in Settings. It handles local status/history/diff/blame/stage/commit/branch for machines without Git. Clone, fetch/pull/push, LFS, interactive rebase, bisect, and submodule network ops still need system Git.

Commands run off the UI thread. Network commands (fetch, pull, push, clone) time out. Git runs with `GIT_TERMINAL_PROMPT=0`, so a remote that needs a login fails fast instead of waiting on an invisible terminal. The UI (`src/auth.ts`) recognizes those failures, asks for credentials and retries the same RPC with an `auth` object. For that call only, `askpass.rs` points `GIT_ASKPASS` / `SSH_ASKPASS` at the Trellis executable, which starts in helper mode (`run_askpass_helper_if_requested`, first thing in both `main`s), prints the answer for the prompt and exits. Secrets live only in that Git process's environment; unrecognized prompts such as host-key confirmation get no answer. Diff and status output is capped so a huge file cannot pin the process.

## History graph

History is paged. `workspace` returns the first 300 commits plus what is needed to continue: the **tips** (every ref that peels to a commit, plus HEAD, resolved in-process with libgit2), a **refs key** that changes when any ref moves, and the **lane state** after the last row. `logPage` returns the next page with `git log --topo-order --skip=N -n M --stdin`, feeding the pinned tips on stdin, so a commit landing while you scroll cannot shift or repeat rows, and lays it out by continuing from the previous lane state (`graph::layout_from`). Pages laid out separately produce the same lanes as one layout (tested), and the UI draws every row at the widest loaded width. A refresh re-reads only the first page and keeps the loaded tail while the refs key is unchanged. The list is virtualized, so a long history does not create a DOM node per commit.

Filtering hides the graph. A full-history search uses `git log --grep` and returns at most 200 hits.

File search does not load the tree up front. `git ls-files` runs when the query is at least two characters, and the response is capped.

## Opening a repository

`discover` finds the top level with `git rev-parse --show-toplevel`, which does not touch the index. Before anything runs `git status`, `repoTrust` (`trust.rs`) reads the repository's own config with `git config --local --list` (no includes followed, nothing executed) and its executable hooks, and reports settings that are commands (`core.fsmonitor`, filter / diff / merge drivers, `core.hooksPath`, `core.sshCommand`, includes, …). If there are any and the user has not trusted this exact set (a fingerprint stored in `trusted-repos.json`), the UI asks before continuing. Why: [security.md](security.md).

## Writes

Staging, commit, switch, stash, tags, revert, cherry-pick, conflict resolution, interactive rebase, and bisect are thin wrappers. Paths must be relative and must not contain `..`. Revisions are checked with `git rev-parse --verify` before they are passed back to Git.

Interactive rebase writes a temporary todo file and runs `git rebase -i` with `GIT_SEQUENCE_EDITOR` pointing at a copy script, so the UI owns the plan instead of opening `$EDITOR`.

Bisect wraps `git bisect start|good|bad|skip|reset` and reads `git bisect log` for progress and the first bad commit.

Submodules use `git submodule status --recursive` and `git submodule update --init --recursive` (optionally for one path).

LFS wraps `git lfs` for ls-files, track/untrack, locks (local JSON when possible), lock/unlock, pull, and push.

Hunk staging rebuilds one hunk from the parsed diff and runs `git apply --cached`. Unstaging a hunk applies that patch in reverse. Line staging rebuilds a partial hunk: selected additions are kept, unselected deletions become context, then the same `git apply --cached` path runs.

## Assist

Providers are a setting, not a compile flag.

- **Local draft** summarizes changed paths. It does not use the network.
- **OpenAI-compatible** sends a truncated diff to `{baseUrl}/chat/completions`. The key is read from an environment variable (`TRELLIS_AI_KEY` by default) and is not written to disk.

The model is only contacted when you press **Ask model**.

## Auto-refresh

`watchStamp` builds a token from `.git` metadata mtimes (HEAD, index, packed-refs, branch tips) plus an in-process libgit2 dirtiness fingerprint (index / worktree / untracked). No `git` subprocesses on this path. The UI long-polls via `watchWait` (filesystem notify on `.git`, ~5s timeout fallback for worktree-only edits); a full `workspace` snapshot runs only when the token changes. System Git availability / version are probed once per process and cached so ordinary commands do not pay for repeated `git --version` spawns.

## Releases and roadmap

See [roadmap.md](roadmap.md) for the shipped feature table and what is still ahead. Shell guidelines live in [design.md](design.md).
