# Status review: where Trellis stands (December 2026)

An honest review of Trellis, first written against **v0.31.0-alpha.5** and updated for **v0.31.0-alpha.6** (both 2026-12-10). It compares Trellis with GitCraft, Fork, Gittyup, GitKraken, Sourcetree, Sublime Merge, and Tower. Each Trellis claim below was checked against the code, not just the feature table in [roadmap.md](roadmap.md). Competitor facts come from their public pages and release notes and may drift.

**Who wrote this.** This review and its alpha.6 update were written by Claude (an AI assistant), which also wrote most of the alpha.6 changes it describes. Read the "done" marks below as the author grading its own work: each claim points at a test, a measurement or the code, but nobody independent has checked them.

## TL;DR

Trellis has a surprisingly broad feature set for its age. It covers most of what people use a Git GUI for: a paged graph, file history and code search, unified and side-by-side diffs, hunk and line staging, a conflict editor, interactive rebase, bisect, LFS, worktrees, GitHub PRs through `gh`, HTTPS/SSH login prompts, and signed auto-update. The architecture behind it is sensible, and since alpha.6 the main workflows are covered by end-to-end tests.

It is also **about two weeks old**. The first commit was 2026-11-26, and it is mostly one author. It has had no real-world user base, and serious security problems (script injection in alpha.5, repository config running commands on open in alpha.6) were still being found and fixed in the latest releases. Treat it as a promising alpha for Linux users who can tolerate breakage. It does not yet replace any of the mature tools listed here.

![Trellis vs. the field: a self-assessed comparison table across project, platform, and core workflows](images/comparison.png)

This image is generated, not hand-drawn — the data lives in [`scripts/comparison-data.mjs`](../scripts/comparison-data.mjs). When a row in the tables below changes, update that file and run `npm run docs:comparison` to regenerate it (see [releasing.md](releasing.md)).

## Maturity snapshot

| Signal | Trellis today |
| --- | --- |
| Age | First commit 2026-11-26, so about 15 days old |
| History | 90 commits, 22 of them co-authored by Claude (all 14 since alpha.5). Tags run from 0.6.0 to 0.31.0-alpha.6 in two weeks |
| Code size | About 26k lines (Rust core + SolidJS UI + CSS) |
| Tests | 93 Rust tests (core, server incl. real-Git askpass tests, desktop), 42 UI unit tests (highlighting, search, split diff, login classifier, CSP / innerHTML guards, settings migrations), and 8 Playwright end-to-end workflows against the real core. End-to-end runs in browser mode (Chromium), not inside the Tauri WebViews |
| CI | rustfmt, clippy `-D warnings`, typecheck, and tests on Linux, Windows, and macOS; end-to-end on Linux. Tag builds produce AppImage, NSIS/zip, and dmg |
| Distribution | Local Arch package, AppImage, Flatpak (user install). Not on Flathub. macOS builds are unsigned and not notarized |
| Security posture | Improving but young. alpha.5 fixed incomplete HTML escaping in the highlighter (a crafted file could run script, and through `runShell` commands) and added a CSP. alpha.6 asks before opening a repository whose own config or hooks run commands, pins the CSP and `innerHTML` sinks with tests, and documents the model in [security.md](security.md). No outside audit |
| Users / issues | No meaningful external user base or issue history yet |
| Release verification | alpha.6 was tested through the core (Rust tests, real Git) and the UI in Chromium (unit + Playwright). It was **not** run in the desktop app (Tauri / WebKitGTK), packaged as an AppImage, or put through the manual smoke in [releasing.md](releasing.md) before tagging |
| Stability promise | A written policy since alpha.6 ([stability.md](stability.md)): batched releases, versioned settings migrations, tolerant settings files. Still alpha: features can change between releases. The early version numbers (31 minors in 15 days) mean little |

## What actually works (verified in code)

- **System `git` by default.** Hooks, signing, SSH agents, and credential helpers behave as they do in the terminal. Optional libgit2 covers local-only workflows.
- **History**: a virtualized list plus a Timeline canvas with lanes, PR chips, and drag-to-merge/rebase/cherry-pick/squash. Paged (300, then 1 000 at a time) with continuous lanes, up to 100 000 commits in memory. Search by message (`--grep`), code change (`-S`), or file across renames (`--follow`).
- **Diff**: unified or side-by-side, whole-file view, image diffs, line staging in both layouts.
- **Staging**: file, hunk, and line staging through `git apply --cached`. Discard, amend, and an undo/redo stack for stage, discard, stash, and merge.
- **Conflicts**: an in-app merge editor plus abort and continue for merge and cherry-pick.
- **Rewrite**: an interactive rebase board (the UI owns the todo list), cherry-pick, revert, reset, and force push.
- **Other ops**: bisect, stash and WIP snapshots, tags, remotes, reflog, worktrees (add, open, remove; asks again before deleting local changes), sparse-checkout, Git identity profiles, and GPG/SSH signing toggles.
- **Remote logins**: HTTPS username/token and SSH key passphrase prompts when a remote refuses, through a built-in askpass helper (not in the Flatpak build). Tested against a local HTTP remote, not yet against GitHub/GitLab or a passphrase-protected SSH key.
- **Repository trust**: asks before running Git in a repository whose own config or hooks can run commands.
- **LFS**: track/untrack, locks, pull/push.
- **Forge**: GitHub only, through the `gh` CLI (list, create, CI checks).
- **Scale engineering**: a `watchStamp` fingerprint plus notify long-polling instead of busy polling, refreshes that re-read only the first history page, capped diff and status output, and benchmarks against raw `git`. Measured on OpenCV (40k commits) and a synthetic 300k-commit repository ([large-repos.md](large-repos.md)).

## Gaps and rough edges (verified in code)

- **Submodules** support status and update only (no add, sync or per-submodule history).
- **Terminal is a non-interactive command runner**, not a pty.
- **Login prompts**: no prompt in the Flatpak build, no OTP / 2FA prompts, and no in-app credential storage (a Git credential helper may store logins).
- **No external diff or merge tool hand-off**, no git-flow, no patch export or apply (`format-patch`/`am`), no GitLab, Bitbucket, or Azure DevOps, and no signature verification display.
- **Very large repositories**: proven on 40k real and 300k synthetic commits, not on kernel- or Chromium-scale real repositories (1M+). Without a commit-graph file, each history page of a 300k repository costs about 0.9 s. At most 100 000 commits stay loaded (about 2.6 KB of heap each).
- **No i18n.** Accessibility is partial (some `aria-` attributes, no audit).
- **Windows and macOS are second-class.** They build and pass CI tests, but day-to-day use is on Linux, and macOS builds trip Gatekeeper.

## Comparison

Legend: ● solid / mature, ◐ present but partial or young, ○ absent.

### Platform, model, and maturity

| | Trellis | GitCraft | Fork | Gittyup | GitKraken | Sourcetree | Sublime Merge | Tower |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Linux | ● (primary) | ● | ○ | ● | ● | ○ | ● | ○ |
| Windows | ◐ | ● | ● | ● | ● | ● | ● | ● |
| macOS | ◐ (unsigned) | ◐ (not notarized) | ● | ● | ● | ● | ● | ● |
| License / price | MIT, free | MIT/Apache, free | Paid (free eval) | MIT, free | Freemium / subscription | Free (proprietary) | Paid (free eval) | Subscription |
| Stack | Tauri + Rust + SolidJS | Rust + egui | Native | Qt / C++ (libgit2) | Electron | Native | Native (custom UI) | Native |
| Age | ~2 weeks | ~6 weeks | ~8 years | ~10 years (GitAhead lineage) | ~10 years | ~13 years | ~8 years | ~15 years |
| Maturity | Early alpha | Early alpha (0.4.x) | Production | Stable, small team | Production | Production (slow-moving) | Production | Production |

### Core workflows

| | Trellis | GitCraft | Fork | Gittyup | GitKraken | Sourcetree | Sublime Merge | Tower |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Commit graph | ● (paged, 100k loaded) | ● | ● | ● | ● | ● | ● | ● |
| Hunk / line staging | ● | ● | ● | ● | ● | ● | ● | ● |
| Conflict editor | ◐ (young) | ◐ | ● | ◐ | ● | ◐ (external tool) | ● | ● |
| Interactive rebase | ● (board) | ● | ● | ○ | ● | ◐ | ◐ | ● |
| Drag-and-drop ops on graph | ● | ○ | ◐ | ○ | ● | ○ | ○ | ● |
| Undo / redo | ◐ (selected ops) | ● (most ops) | ○ | ○ | ● | ○ | ◐ | ● |
| Bisect | ● | ○ | ○ | ○ | ○ | ○ | ○ | ○ |
| File history / pickaxe search | ● (new) | ● | ● | ● | ● | ● | ● | ● |
| Blame | ● | ● | ● | ● | ● | ● | ● | ● |
| Side-by-side diff | ● (new) | ? | ● | ● | ● | ● | ● | ● |
| Worktrees | ● | ● | ● | ○ | ● | ○ | ○ | ● |
| Submodules | ◐ | ? | ● | ● | ● | ● | ● | ● |
| Git LFS | ● | ○ | ● | ● | ● | ● | ● | ● |
| Integrated terminal | ◐ (no pty) | ● (pty) | ○ | ○ | ● | ○ | ○ | ○ |
| Credential prompting | ◐ (new; not in Flatpak) | ? | ● | ● | ● | ● | ● | ● |

### Integrations and extras

| | Trellis | GitCraft | Fork | Gittyup | GitKraken | Sourcetree | Sublime Merge | Tower |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| GitHub PRs | ◐ (via `gh`) | ◐ (via `gh`) | ◐ | ○ | ● | ◐ | ○ | ● |
| GitLab / Bitbucket / Azure | ○ | ◐ (GitLab via `glab`) | ◐ | ○ | ● | ● (Bitbucket) | ○ | ● |
| AI commit assist | ◐ (offline + OpenAI-compatible) | ○ | ○ | ○ | ● | ○ | ○ | ◐ |
| git-flow | ○ | ○ | ● | ○ | ● | ● | ○ | ● |
| Large-repo performance | ◐ (paged; 300k synthetic measured) | ? | ● | ● | ◐ (Electron overhead) | ◐ | ● (best in class) | ● |
| Signed / notarized builds | ◐ (updater signed, macOS not) | ○ | ● | ● | ● | ● | ● | ● |

`?` means not verified from public material.

## Honest positioning

- **Against Fork, Tower, Sublime Merge, GitKraken, and Sourcetree**: Trellis is not competitive on maturity, polish, edge-case handling, or trust. Those tools have years of bug reports from real users behind them. Since alpha.6 the everyday feature gaps (file history, code search, split diff, logins) are closed on paper, so the gap is now mostly maturity. Its distinctive pieces are bisect in the UI, the drag-driven Timeline, LFS locks, repository trust, and the offline commit assist, and none of them has been tested by real users.
- **Against Gittyup**: Gittyup is the incumbent free Linux GUI. Trellis already has more features (interactive rebase, worktrees, PRs, bisect, undo) and a more modern look, but Gittyup is far more proven. Recommending Trellis over it today would be premature.
- **Against GitCraft**: this is the fair comparison. Both are weeks-old, Rust-based, free, cross-platform alphas aiming at the same space. GitCraft has a real pty terminal, GitLab support, and broader undo, plus a small early community (hundreds of stars, outside contributors). Trellis now matches it on file history and code search and adds LFS, bisect, sparse-checkout, signing settings, the Timeline drag model, login prompts, repository trust, end-to-end tests, and more release infrastructure (auto-update, CI matrix, Flatpak/Arch packaging). Trellis is ahead on feature breadth, GitCraft on community and on having outside contributors. I have not compared the two projects' test suites. Both would fail a "use it at work every day" test today.
- **Linux niche**: Fork, Tower, and Sourcetree do not run on Linux. A free, modern-feeling, Linux-first client is a real gap that Trellis can fill, with Sublime Merge (paid) and GitKraken (subscription, Electron) as the main competition there.

## What would move Trellis from alpha to beta

Status after 0.31.0-alpha.6:

1. ~~**Close everyday gaps**~~ **Done:** file history across renames, pickaxe search, side-by-side diff, and HTTPS/SSH login prompts. Worktree add/remove already existed; this review was wrong to call them list-only. Removal forced deletion of local changes, which is fixed.
2. ~~**Test the UI**~~ **Done, in browser mode:** Playwright end-to-end tests for stage → commit → push, conflict resolution, interactive rebase, search, logins, worktree removal, repository trust and history paging, in CI. Still missing: running them inside the real Tauri WebViews (WebKitGTK, WebView2, WKWebView).
3. ~~**Security pass**~~ **Done:** innerHTML sinks and CSP pinned by tests, a written model ([security.md](security.md)), and a fix for the worst finding: opening a folder whose `.git/config` sets `core.fsmonitor` ran that command immediately. Trellis now asks first. No outside review yet.
4. ~~**Stability policy**~~ **Done:** [stability.md](stability.md), versioned settings migrations, settings files that survive added fields. It only counts if the next releases follow it.
5. **Large repositories, partly done:** history pages past 5 000 with continuous lanes, measured on 40k real and 300k synthetic commits. Not yet tried on kernel- or Chromium-scale real repositories, and per-row memory caps the list at 100 000.
6. **Distribution trust**: Flathub, macOS notarization, Windows code signing.
7. **Users**: get outside people filing issues. Until that happens, "works" means "works on the maintainer's machine". This is now the biggest gap.
