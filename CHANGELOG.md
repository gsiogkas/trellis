# Changelog

## 0.31.0-alpha.6

### Security

- **Repository trust.** Opening a folder whose own `.git/config` sets `core.fsmonitor` to a command ran that command right away, because Trellis runs `git status` on open (an archive or shared folder that arrives with its `.git` can do this). Trellis now lists repository-local settings and hooks that can run commands (fsmonitor, filter / diff / merge drivers, hooksPath, sshCommand, includes, …) and asks **Trust and open** / **Don't open** before running Git there. The answer is remembered until those commands change. Cloned repositories never ask. See [docs/security.md](docs/security.md).
- Tests now fail if the desktop CSP loosens or if any `innerHTML` receives anything other than escaped highlighter output.
- **Worktree removal no longer forces.** Remove used `git worktree remove --force`, deleting uncommitted and untracked files in the worktree without warning. It now stops and asks a second time before deleting them.

### Added

- **File history and code search.** The History search has Message / Code / File modes: commits that add or remove a piece of text (`git log -S`), or one file's history across renames (`git log --follow`). **File history** in the file context menus and a **History** button on a commit's files.
- **Side-by-side diff.** Unified / Split toggle on Diff (remembered); line staging works in both.
- **Remote logins.** When fetch, pull, push, clone, LFS or submodule update is refused, Trellis asks for an HTTPS username and password/token or an SSH key passphrase and retries, through a built-in askpass helper. Nothing is stored by Trellis. Not available in the Flatpak build yet.
- **History past 5 000 commits.** History is paged (300, then 1 000 per scroll) with continuous graph lanes, up to 100 000 commits loaded; refreshes re-read only the first page. Measured on a 300k-commit repository; see [docs/large-repos.md](docs/large-repos.md), including why a commit-graph makes paging about 6× faster.
- **End-to-end tests** (`npm run test:e2e`, Playwright, in CI): stage → commit → push, merge conflicts, interactive rebase, search, logins, worktrees, repository trust, paging.
- Docs: [security.md](docs/security.md), [stability.md](docs/stability.md) (versioning, release cadence, settings across upgrades), and an honest [status review](docs/status-review.md) against other Git clients.

### Changed

- Stored UI settings carry a version and are migrated once at startup (`src/storage.ts`). Core settings files keep the fields they have when a field is added, instead of resetting entirely.
- Changelog entries are grouped as Added / Changed / Fixed / Security / Breaking from this release on.

### Fixed

- Clippy errors under Rust 1.95, and a sparse-checkout test that could never fail.

## 0.31.0-alpha.5

- **Security:** syntax highlighting escaped only part of `.json`, `.css`, `.html` and Markdown list lines before they reached `innerHTML`, so a crafted file in a repository could run script in the window when viewed, and through `runShell`, run commands. All languages now go through one escaping tokenizer, with regression tests.
- **Security:** the desktop window has a Content Security Policy (was `csp: null`).
- **Security:** the browser-mode API (`npm run server`) no longer allows any origin. It refuses non-loopback `Host` and `Origin` headers, so other websites and DNS-rebinding pages cannot call it.
- **Security (Windows):** paths like `\x` and `C:x` no longer pass the "inside the repository" check.
- Windows: **Open in VS Code** launches `code.cmd`; **Open terminal** no longer passes the folder through `cmd`'s parser.
- Linux: **Open terminal** works with wezterm and xterm.
- **App ID is now `dev.gsiogkas.trellis`** (was `dev.cvrlab.trellis`): Tauri identifier, desktop files, icons, Flatpak manifest. On first launch the desktop app copies the old WebView storage (theme, layout, open tabs, saved Git identity profiles) to the new ID and leaves the old folder in place. Tested end to end on Linux; Windows and macOS use the same copy, best effort. A Flatpak install is a new app ID, so its storage under `~/.var/app/` is not carried over.
- Repository URLs (updater feed, PKGBUILD, Flatpak metainfo, docs) point at `gsiogkas/trellis`; the updater was checking `cvrlab/trellis`.
- Welcome screen shows the real version (it said 0.23.0).
- Rust: workspace lints forbid `unsafe` and deny `unwrap` / `expect` / `panic` in shipped code; clippy is clean with `-D warnings`; the workspace is rustfmt-formatted.
- CI: rustfmt, clippy, typecheck and UI tests on every push, plus core/server tests and a desktop compile check on Linux, Windows and macOS.
- `npm test` runs every Rust crate plus the UI tests (`npm run test:ui`).

## 0.31.0-alpha.4

- Release notes / README / install docs: Linux-centric disclaimer, macOS Gatekeeper “damaged” caveat (`xattr -cr`), and invite to test, file issues, or contribute.
- Fix Release workflow validation (drop invalid job `if` / matrix filter) so tag builds can run.

## 0.31.0-alpha.3

- Release CI: add **macOS** `.dmg` / `.app` for Apple Silicon and Intel alongside Linux AppImage and Windows NSIS/portable.
- Docs updated for three-platform portable releases; manual Release runs can pick a platform subset (tag pushes still build all).

## 0.31.0-alpha.2

- Windows CI: force `core.autocrlf=false` in test repos; drive interactive rebase via shell `cp` with forward-slash paths; compare worktree paths after canonicalize.

## 0.31.0-alpha.1

- First public **alpha** tag: GitHub Actions builds portable **Linux AppImage** (+ `.deb` when available) and **Windows** NSIS + portable zip and attaches them to the release for `v*` tags. See [docs/releasing.md](docs/releasing.md#github-actions-portable-releases).

## 0.30.7

- Stats heatmap: choose 1–10 years of history; hover a day for commit previews; click to list/open commits (subject / author / hash).
- Beginner tips: clickable **?** guides near key actions (Working copy / History, Stage & commit, Branches, Stats); toggle in Settings.

## 0.30.6

- Fix Branches / Tags sidebar lists: `for-each-ref` does not expand `%x1f`, so every row was dropped; use a real separator and include remote-tracking branches.
- Stats sidebar: commit / merge / contributor / branch / tag counts plus a GitHub-style year commit heatmap.

## 0.30.5

- Faster Git hot paths (especially Windows): cache system `git --version` probes; compute `watchStamp` in-process via libgit2; skip `rev-parse` on known repo roots; long-poll `.git` with notify (`watchWait`) instead of spawning Git every 1.5s.

## 0.30.4

- Shell scales with the window: denser below ~1600×860, roomier on Full HD, a bit more air at 1440p+. Default desktop window is 1600×900; list/timeline rows and pane defaults follow.
- Windows: hide the extra console window Git used to flash on every command (opening a repo no longer storms consoles).

## 0.30.3

- Ribbon overflow: non-shrinking controls, density step-down, Sync / Branch / Tools menus when the window is too narrow (no overlapping icons).
- Typecheck fixes for Timeline undo payloads and snapshot restore; release-candidate checklist in [docs/releasing.md](docs/releasing.md).
- RC verification recorded for 0.30.3 (core tests, typecheck, Vite build, AppImage + local Linux install smokes).

## 0.30.2

- Ship local Linux packages: `npm run package:appimage` (AppImage + optional `.deb` under `artifacts/`) and `npm run package:flatpak`; README / install / roadmap updated.
- CLI path open: `trellis .` opens a Git folder or offers Initialize / Quit.
- Ribbon auto-compacts on resize; change-list select/deselect masters; Trellis mark / name rationale docs.

## 0.30.1

- Linux packaging scripts and Flatpak host-git shims; docs are Linux-first.
- Clear stale selections so actions deactivate: toggle-off for commit/file clicks, drop diff line picks when the diff context changes, prune change multi-select on refresh.

## 0.30.0

- Rename branch from the Branches context menu.
- Merge / cherry-pick Continue + Abort banners (alongside rebase / bisect).
- Restore a path from a selected commit (commit-file context menu).
- Diff vs upstream (`@{upstream}…HEAD`) from the toolbar and command palette; range diff + file list in the History column.

## 0.29.0

- Timeline drag-and-drop: merge (branch chip), cherry-pick, Alt-drop rebase, Shift-drop new branch, tip-on-parent squash (undoable).
- Broader undo stack for stage / unstage / discard (path stash), stash, WIP snapshots, and merge/cherry-pick/squash.
- Object-aware Quick Actions in the command palette (selected commit / file / latest snapshot).
- WIP **Snapshot** (toolbar + Stashes + palette): stash+reapply so work stays in place; Restore from the stashes list.
- `stashPush` accepts optional path filters (used by undoable discard).

## 0.28.1

- Handle Git lock contention gracefully: retry briefly when `.git/*.lock` is held by another process, then show a clear “Git is busy” toast instead of raw fatal errors; silent auto-refresh skips lock noise.

## 0.28.0

- Repo tabs for multi-repo switching (persisted).
- Undo/redo stack (commits, branch switches) plus toolbar Undo/Redo.
- Conflict merge UI with ours/theirs/base/result editor.
- Push options dialog (upstream, force-with-lease, force, tags) with safety confirm.
- Denser keybindings: branch, stash, fetch, push, commit+push, undo/redo, open folder/terminal/VS Code.
- Open external: folder, system terminal, VS Code from the toolbar.
- Diff syntax coloring, whole-file toggle, clearer binary/LFS hint.
- PR chips on History/Timeline, CI checks in the PR dialog, template hint.
- Timeline branch-column chips for spotlight navigation.
- Work profiles for user.name / user.email (local or global).

## 0.27.0

- Pull strategy menu (default / ff / ff-only / rebase / fetch-all) on the toolbar and in Settings; choice persists.
- Left-panel filter for Branches, Tags, Stashes, Remotes, Reflog; hover a branch/tag to spotlight matching commits in History and Timeline.
- Ghost branch label on the selected commit (nearest containing local branch).
- Commit box split into summary + description.
- Timeline polish: WIP card when dirty, focus/dim on hover, denser ambient canvas.
- Lightweight syntax coloring in the framed editor (no extra dependency).

## 0.26.0

- Wide **Timeline** view in the main pane: full-width history canvas with author avatars, lane rails, hover actions, file chips, and motion (respects reduced-motion). History workspace opens Timeline by default; Diff stays one click away.

## 0.25.2

- History graph uses topo-order (and `--all` for All branches) so diverging branches open real lanes instead of looking flat; graph stays visible while filtering.

## 0.25.1

- Resizable panes: drag splitters between sidebar, Working copy/History, and Diff (widths persist). History commit-detail height is resizable too.
- Toolbar size is configurable in Settings (compact / comfortable / large ribbon); default is large labeled icons.

## 0.25.0

- Unlock chrome and rearrange for clearer UX: compact toolbar, icon-rail sidebar, **Working copy** / **History** modes in the middle column, Diff as the main reading pane.
- History shows commit detail + changed files under the graph; stage & commit stays on Working copy.
- Design docs and UI rule updated (no ribbon lock).

## 0.24.1

- Remove the interactive PTY shell from Terminal (too fragile to ship). Keep the non-interactive command runner; docs updated.

## 0.24.0

- Right-click context menus across History (cherry-pick, revert, checkout, branch/tag, rebase, bisect marks, soft/mixed/hard reset), Changes, Files, Branches, Tags, Stashes, Remotes, Worktrees, Submodules, and Reflog.
- New branch dialog starts from the selected commit when one is selected.
- `resetTo` RPC for soft / mixed / hard reset to a revision.
- Window icon apply so the titlebar shows the Trellis mark.

## 0.23.0

- Pull requests via GitHub CLI (`gh`): list/create from the command palette.
- Sparse-checkout dialog (init / set patterns / disable).
- Commit signing controls in Settings (GPG / SSH / off) and status-bar indicator.
- Custom keybindings in Settings (`mod+k`, `mod+o`, commit, refresh).
- Windows/macOS local installer build scripts; install docs updated.
- History pages skip an extra `remote -v` round-trip (ref chips still use log decorations).

## 0.22.0

- Interactive PTY shell experiment in Terminal (removed in 0.24.1).

## 0.21.0

- Optional **libgit2** engine (non-default): when system Git is missing, Trellis offers Install Git vs Use libgit; Settings can switch engines. Local status/history/diff/blame/stage/commit/branch work under libgit; clone/network/LFS/rebase/bisect still need system Git.

## 0.20.4

- Windows turn-key bench pack: `scripts/windows/Bench-All.ps1` (fixtures + Trellis/git + optional public clones + GUI trial stopwatch), docs in `docs/benchmarks-windows.md`.
- `bench_suite` picks up `real-*` fixture folders and `TRELLIS_BENCH_REAL` paths on any OS.

## 0.20.3

- Benchmark competitors: pluggable players (`--players`, `scripts/bench-players/` adapters for lazygit/gitui, `TRELLIS_BENCH_MANUAL` JSON for Fork/GitKraken/…).

## 0.20.2

- Workflow benchmarks: synthetic small / medium / large repos, make-up open/refresh/history/diff/blame flows, Trellis vs raw git timings (`npm run bench:workflows`, `docs/benchmarks.md`).

## 0.20.1

- Opening another repository clears the previous workspace and ignores stale refresh results so the UI switches to the new folder.
- Window / favicon use the Trellis mark instead of the old default Tauri logo.

## 0.20.0

- Ready-state accent on ribbon and key actions so available operations are obvious; unavailable ones stay muted and disabled.
- Stash workflow: ribbon **Pop** and **Stashes**, sidebar Stash / Stash +untracked / Pop latest, plus Apply / Pop / Drop per entry; command palette entries for the same.

## 0.19.0

- New app icon (trellis lattice + branch mark) embedded in desktop bundles and local Linux/Arch installs.
- Local Linux install scripts (`npm run install:local` / `install:arch`) so a release build can be installed and refreshed without `tauri dev`.
- Install docs cover GitHub Releases downloads and Arch packaging.
- Usability: rebase dialog commit picker and layout; editor undo/redo via uncontrolled textarea plus Ctrl/Cmd+S.

## 0.18.0

- Deeper LFS: list track patterns and locks, Track / Untrack, Lock / Unlock from the LFS sidebar.

## 0.17.0

- Desktop auto-update: check and install signed builds from the release feed (Settings / command palette). See `docs/releasing.md`.

## 0.16.0

- Submodules sidebar: list status, Update one or all (`git submodule update --init --recursive`), open a submodule as a repository.

## 0.15.0

- Bisect: start with bad/good commits, mark Good / Bad / Skip on the current checkout (or a selected commit), show first-bad when found, and Reset.

## 0.14.0

- Interactive rebase: plan dialog (pick / squash / fixup / drop / edit / reword, reorder), start via system `git rebase -i`, and Continue / Skip / Abort while paused.

## 0.13.3

- Opening a non-Git folder no longer throws into a broken UI: clear message, keep the previous repo, and offer Initialize.

## 0.13.2

- Reload the Files tree when the open repository changes (it previously stayed on the first project).

## 0.13.1

- Dense commit/changes file lists on the right (same 22px row logic as the file tree).
- Document shipped features and roadmap in `docs/roadmap.md`.

## 0.13.0

- Edit and a minimal terminal open in the center Diff/Blame frame by default (modal editor still configurable in Settings).
- `runShell` runs non-interactive commands in the repository folder with captured output.

## 0.12.0

- Git LFS sidebar: list tracked files, show install status, Pull and Push through system `git lfs`.

## 0.11.0

- Visual image diff: PNG/JPEG/GIF/WebP/BMP/SVG/ICO show side-by-side before/after previews (working tree, staged, or commit).

## 0.10.3

- Lock the look-and-feel in `docs/design.md` and a Cursor UI rule so later features keep the ribbon, dense tree, framed editor, and vertical sidebar.

## 0.10.2

- Fix file/folder names missing in the tree (row layout was clipped).
- Diff and blame lines no longer draw thick button borders between rows.
- Left sidebar uses a vertical view menu (Files, Branches, Tags, …) instead of wrapping pills.

## 0.10.1

- Dense file explorer rows with small type icons; edit via double-click or right-click (no per-row Edit button).
- Framed file editor modal with a bordered code pane and chrome header.

## 0.10.0

- Fork-inspired action ribbon: large labeled icons for Fetch, Pull, Push/Publish, Stash, New Branch, Open, Commands, Insight, Theme, Refresh, and Undo.
- History filter and All branches / This branch move into the history pane so the ribbon stays action-focused.
- File and changes lists keep status letters; icon weight lives on the ribbon.

## 0.9.0

- File explorer tree in the sidebar (expand folders, search, edit).
- Changes explorer grouped into Conflicts / Staged / Unstaged / Untracked with multi-select.
- Commit message auto-suggested from staged files; edit anytime or press Suggest again.

## 0.8.1

- Stronger, theme-aware diff and blame colors so added/removed lines stay readable in every theme.

## 0.8.0

- Themes: cycle dark, light, slate, and forest from the toolbar.
- In-app text editor for repository files (open from Files, Diff, or the command palette).
- Repository insight: local briefing of branch, recent commits, and dirtiness, with optional model rewrite.

## 0.7.1

- Document the DepthAI large-repo demo and add `bench_repo` to time `watchStamp`, workspace, and log against a multi-thousand-commit tree.

## 0.7.0

- Line-level stage and unstage: click changed lines in the working-tree diff, then stage or unstage the selection (or use the hunk button when lines are selected).

## 0.6.0

- Worktrees sidebar: list linked checkouts, open one, add a new worktree with an optional new branch, and remove a worktree.

## 0.5.0

- Blame view for the selected file (working tree or a commit). Virtualized for long files; click a line to jump to that commit.

## 0.4.0

- Auto-refresh: a cheap `watchStamp` fingerprint of HEAD, the index, and dirtiness polls every 1.5s and reloads the workspace when something changes outside the window.

## 0.3.0

- Desktop interface for history, the commit graph, diffs, the working tree, and the branch sidebar.
- Stage, unstage, hunk stage, discard, commit, amend, checkout, fetch, pull, push, stash, tags, clone, and init from the window.
- Local API (`trellis-server`) so the same UI runs in a browser during development.
- Command palette, keyboard shortcuts, light and dark themes, and an offline commit draft with an optional model provider.

## 0.2.0

- Rust git engine: status, virtualized-ready history graph, diffs, branches, tags, remotes, stashes, and reflog.
- Writes go through system `git`: stage and hunk stage, commit, checkout, fetch, pull, push, stash, tags, clone, init, revert, cherry-pick, and conflict resolution.
- Pluggable assist seam: an offline commit draft, plus an OpenAI-compatible provider that stays disabled until an API key is present.
- Single `rpc` entry point shared by the desktop shell and the local server.

## 0.1.0

- Tauri 2 + SolidJS application shell named Trellis.
- Workspace layout, MIT license, and versioning via git tags.
