# Features and roadmap

Trellis follows a one-feature-per-commit cadence. The shell look-and-feel is locked in [design.md](design.md).

## Shipped

| Area | What you get |
| --- | --- |
| Shell | Ribbon (Fetch / Pull / Push / Stash / …), vertical sidebar menu, dense file tree, dense changes/commit file lists, status bar |
| History | Virtualized commit graph, all/this branch, filter + full-history search, working-copy row |
| Diff | Text + visual image diffs, hunk/line stage, Diff / Blame / Edit / Terminal frame |
| Edit | Framed editor by default; modal optional in Settings |
| Terminal | Minimal non-interactive command runner in the repo folder |
| Changes | Conflicts / Staged / Unstaged / Untracked, multi-select, auto-suggested commit messages |
| Refs | Branches, tags, stashes, remotes, worktrees, reflog |
| LFS | List tracked files, Pull / Push when git-lfs is installed |
| Themes | Dark, light, slate, forest |
| Assist | Offline commit draft / explain / insight; optional OpenAI-compatible model |
| Ops | Open / clone / init, fetch / pull / push / publish, cherry-pick / revert / undo soft, conflict ours/theirs |
| Scale | `watchStamp` auto-refresh, capped log pages, DepthAI large-repo notes |

## Roadmap

Near-term candidates (order may change):

1. **Interactive rebase** UI (reorder / squash / edit with a clear plan)
2. **Bisect** flow with good/bad marks
3. **Submodules** list and update
4. Richer **terminal** (optional PTY) if framed minimal mode is not enough
5. **Auto-update** for desktop builds
6. Deeper **LFS** (lock/unlock, track patterns) beyond list/pull/push

Out of scope for now unless requested: reinventing Git in-process (we keep system `git`), and redesigning the locked shell chrome.
