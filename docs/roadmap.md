# Features and roadmap

Trellis follows a one-feature-per-commit cadence. The shell look-and-feel is locked in [design.md](design.md).

## Shipped

| Area | What you get |
| --- | --- |
| Shell | Ribbon (Fetch / Pull / Push / Stash / …), vertical sidebar menu, dense file tree, dense changes/commit file lists, status bar |
| History | Virtualized commit graph, all/this branch, filter + full-history search, working-copy row |
| Diff | Text + visual image diffs, hunk/line stage, Diff / Blame / Edit / Terminal frame |
| Edit | Framed editor by default; modal optional in Settings |
| Terminal | Non-interactive command runner in the center frame (captured output, timeout) |
| Changes | Conflicts / Staged / Unstaged / Untracked, multi-select, auto-suggested commit messages |
| Refs | Branches, tags, stashes, remotes, worktrees, reflog, submodules |
| LFS | List tracked files and patterns, locks, Track / Untrack, Lock / Unlock, Pull / Push when git-lfs is installed |
| Themes | Dark, light, slate, forest |
| Assist | Offline commit draft / explain / insight; optional OpenAI-compatible model |
| Ops | Open / clone / init, fetch / pull / push / publish, cherry-pick / revert / undo soft, conflict ours/theirs, interactive rebase, bisect |
| Scale | `watchStamp` auto-refresh, capped log pages, S/M/L workflow benches vs git ([benchmarks.md](benchmarks.md)) |
| Desktop | Signed auto-update check/install from the release feed |
| Engine | System `git` (default); optional in-process **libgit2** when Git is missing or chosen in Settings |
| Forge | Pull requests via `gh` (list / create) |
| Sparse | Sparse-checkout init / patterns / disable |
| Signing | `commit.gpgsign` + format (GPG/SSH) in Settings and status bar |
| Keys | Custom keybindings (palette / open / commit / refresh) |
| Packs | Windows / macOS local installer build scripts |

## Roadmap

Near-term candidates (order may change): deeper PR review UI, partial-clone helpers beyond sparse-checkout, more keybinding coverage.

Out of scope unless requested: redesigning the locked shell chrome.
