# Features and roadmap

Trellis follows a one-feature-per-commit cadence. Shell layout guidelines live in [design.md](design.md) (chrome unlocked for UX clarity).

## Shipped

| Area | What you get |
| --- | --- |
| Shell | Configurable ribbon (compact / comfortable / large; auto-fits narrow windows), viewport fit (dense / roomy / wide), repo tabs, icon-rail sidebar, Working copy / History modes, Diff main pane, status bar |
| History | Dense list + wide **Timeline** canvas (WIP, ghost, PR chips, branch columns), all/this branch, filter + search by message, code change (`-S`), or file (history across renames) |
| Diff | Syntax-colored diffs, unified or side-by-side (split), whole-file toggle, image diffs, hunk/line stage, Timeline / Diff / Blame / Edit / Terminal |
| Edit | Framed editor with lightweight syntax coloring; modal optional in Settings |
| Terminal | Non-interactive command runner; Open system terminal / folder / VS Code |
| Changes | Conflict merge editor, Staged / Unstaged / Untracked, multi-select with section / pick-bar masters, summary + body, auto-suggested messages |
| Refs | Branches (local + remote-tracking; switch / rename / delete), tags, stashes + WIP snapshots, remotes, worktrees, reflog, submodules; Stats (counts + commit heatmap); left-panel list filter |
| LFS | List tracked files and patterns, locks, Track / Untrack, Lock / Unlock, Pull / Push when git-lfs is installed |
| Themes | Dark, light, slate, forest |
| Assist | Offline commit draft / explain / insight; optional OpenAI-compatible model |
| Ops | Open / clone / init, HTTPS / SSH login prompt for network commands, `trellis .` / path CLI (init-or-quit if not a repo), fetch / pull (strategy menu) / push options / publish, cherry-pick / revert, merge/cherry-pick abort+continue, undo/redo stack (stage/discard/stash/merge), WIP snapshots, restore path from revision, diff vs upstream, Timeline drag (merge/rebase/cherry-pick/squash/branch), object-aware Quick Actions, conflict merge UI, interactive rebase board, bisect |
| Profiles | Saved Git identity profiles (name/email, local or global) |
| Keys | Dense shortcuts (commit, commit+push, branch, stash, fetch/push, undo/redo, open external) |
| Scale | `watchStamp` auto-refresh, paged history with continuous lanes (up to 100k loaded; refresh re-reads one page), S/M/L workflow benches vs git ([benchmarks.md](benchmarks.md)), paging bench ([large-repos.md](large-repos.md)) |
| Desktop | Signed auto-update check/install from the release feed; Trellis window / desktop mark |
| Engine | System `git` (default); optional in-process **libgit2** when Git is missing or chosen in Settings |
| Forge | Pull requests via `gh` (list / create / CI checks / graph chips) |
| Sparse | Sparse-checkout init / patterns / disable |
| Trust | Asks before opening a repository whose own config or hooks can run commands ([security.md](security.md)) |
| Signing | `commit.gpgsign` + format (GPG/SSH) in Settings and status bar |
| Keys | Custom keybindings (palette / open / commit / refresh) |
| Packs | Linux AppImage / Flatpak / Arch local packages; Windows / macOS local installer build scripts |

## Roadmap

Near-term candidates (order may change), mostly from the alpha-to-beta list in [status-review.md](status-review.md):

- Run the end-to-end tests inside the real desktop WebViews, and smoke-test every release in the desktop app.
- Try history paging on kernel- / Chromium-scale real repositories; cut per-row memory so more than 100k commits can stay loaded; suggest writing a commit-graph when one is missing.
- Login prompt in the Flatpak build; OTP / 2FA prompts.
- Distribution trust: Flathub, macOS notarization, Windows code signing.
- Submodule add / sync, an interactive (pty) terminal, GitLab merge requests.
- Drag-to-PR on Timeline, inline PR review comments, partial-clone helpers beyond sparse-checkout.

Out of scope unless requested: a wholly new visual language unrelated to density/tokens.
