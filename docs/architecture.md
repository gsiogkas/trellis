# Architecture

Trellis is a desktop Git client. The interface is a SolidJS view. All Git work happens in Rust, through the `git` binary that is already installed.

```
SolidJS UI
   |  Tauri invoke("rpc")  or  POST /api/rpc
   v
trellis-core::rpc
   |  git --no-pager -C <repo> …
   v
system git
```

## Crates

| Crate | Role |
| --- | --- |
| `trellis-core` | Status, history graph, diffs, and every write. Tested without a window. |
| `trellis-server` | HTTP adapter on `127.0.0.1:4737` for browser development. |
| `src-tauri` (`trellis`) | Desktop shell. One command, `rpc`, calls the same core. |

The UI never shells out. Both adapters send `{ cmd, args }` and get JSON back. Command names are the same in the desktop app and in the browser.

## Why system Git

Reads and writes both use `git`. That keeps hooks, commit signing, SSH agents, credential helpers, and merge behavior aligned with the terminal. A library reimplementation would drift on exactly the operations people trust a GUI to get right.

Commands run off the UI thread. Network commands (fetch, pull, push, clone) time out. Diff and status output is capped so a huge file cannot pin the process.

## History graph

`git log` returns a bounded page (300 commits, then 600, up to 5000). Lane layout is computed for that page only: each commit records the vertical rails and fork curves the row should draw. The list is virtualized, so a long page does not create a DOM node per commit.

Filtering hides the graph. A full-history search uses `git log --grep` and returns at most 200 hits.

File search does not load the tree up front. `git ls-files` runs when the query is at least two characters, and the response is capped.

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

`watchStamp` builds a token from `.git` metadata (HEAD, index, packed-refs, branch tips) plus quiet `diff-index` / `diff-files` exit codes and a hashed directory-only untracked listing. The UI polls that token; a full `workspace` snapshot runs only when the token changes. That keeps large trees from paying for a full log on every tick.

## Releases and roadmap

See [roadmap.md](roadmap.md) for the shipped feature table and what is still ahead. The look-and-feel is locked in [design.md](design.md).
