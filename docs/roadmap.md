# Features and roadmap

Trellis follows a one-feature-per-commit cadence. Shell layout guidelines live in [design.md](design.md) (chrome unlocked for UX clarity).

## Shipped

| Area | What you get |
| --- | --- |
| Shell | Compact toolbar, icon-rail sidebar, Working copy / History modes, Diff main pane, status bar |
| History | Dense list + wide **Timeline** canvas (WIP card, ghost branch, hover spotlight), all/this branch, filter + search |
| Diff | Text + visual image diffs, hunk/line stage, Timeline / Diff / Blame / Edit / Terminal frame |
| Edit | Framed editor with lightweight syntax coloring; modal optional in Settings |
| Terminal | Non-interactive command runner in the main pane (captured output, timeout) |
| Changes | Conflicts / Staged / Unstaged / Untracked, multi-select, summary + body commit fields, auto-suggested messages |
| Refs | Branches, tags, stashes, remotes, worktrees, reflog, submodules; left-panel list filter |
| LFS | List tracked files and patterns, locks, Track / Untrack, Lock / Unlock, Pull / Push when git-lfs is installed |
| Themes | Dark, light, slate, forest |
| Assist | Offline commit draft / explain / insight; optional OpenAI-compatible model |
| Ops | Open / clone / init, fetch / pull (strategy menu) / push / publish, cherry-pick / revert / undo soft, conflict ours/theirs, interactive rebase, bisect |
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

Out of scope unless requested: a wholly new visual language unrelated to density/tokens.
