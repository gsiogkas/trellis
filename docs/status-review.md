# Status review: where Trellis stands (December 2026)

An honest review of Trellis as of **v0.31.0-alpha.5** (2026-12-10). It compares Trellis with GitCraft, Fork, Gittyup, GitKraken, Sourcetree, Sublime Merge, and Tower. Each Trellis claim below was checked against the code, not just the feature table in [roadmap.md](roadmap.md). Competitor facts come from their public pages and release notes and may drift.

## TL;DR

Trellis has a surprisingly broad feature set for its age. It covers most of what people use a Git GUI for: a graph, hunk and line staging, a conflict editor, interactive rebase, bisect, LFS, worktree and submodule listing, GitHub PRs through `gh`, and signed auto-update. The architecture behind it is sensible.

It is also **about two weeks old**. The first commit was 2026-11-26, there are 76 commits, and it is mostly one author. It has had no real-world user base, the UI has no automated tests beyond the highlighter and version checks, and a script-injection-to-command-execution bug was found and fixed only in the latest release. Treat it as a promising alpha for Linux users who can tolerate breakage. It does not yet replace any of the mature tools listed here.

## Maturity snapshot

| Signal | Trellis today |
| --- | --- |
| Age | First commit 2026-11-26, so about 15 days old |
| History | 76 commits, 68 by the maintainer and 8 AI-assisted. Tags run from 0.6.0 to 0.31.0-alpha.5 in two weeks |
| Code size | About 23.5k lines (Rust core + SolidJS UI + CSS) |
| Tests | 62 Rust tests (core + server), all passing. 18 UI unit tests (highlighting, version). No end-to-end or UI interaction tests |
| CI | rustfmt, clippy `-D warnings`, typecheck, and tests on Linux, Windows, and macOS. Tag builds produce AppImage, NSIS/zip, and dmg |
| Distribution | Local Arch package, AppImage, Flatpak (user install). Not on Flathub. macOS builds are unsigned and not notarized |
| Security posture | Improving but young. 0.31.0-alpha.5 fixed incomplete HTML escaping in the highlighter, which let a crafted repo file run script in the window and, through `runShell`, run commands. CSP was added only in that release |
| Users / issues | No meaningful external user base or issue history yet |
| Stability promise | None. The version number is a commit-cadence counter, not a compatibility signal (31 minor versions in 15 days) |

## What actually works (verified in code)

- **System `git` by default.** Hooks, signing, SSH agents, and credential helpers behave as they do in the terminal. Optional libgit2 covers local-only workflows.
- **History**: a virtualized list plus a Timeline canvas with lanes, PR chips, and drag-to-merge/rebase/cherry-pick/squash. Paged at 300 commits, up to **5000**. `--grep` search returns at most 200 hits.
- **Staging**: file, hunk, and line staging through `git apply --cached`. Discard, amend, and an undo/redo stack for stage, discard, stash, and merge.
- **Conflicts**: an in-app merge editor plus abort and continue for merge and cherry-pick.
- **Rewrite**: an interactive rebase board (the UI owns the todo list), cherry-pick, revert, reset, and force push.
- **Other ops**: bisect, stash and WIP snapshots, tags, remotes, reflog, sparse-checkout, Git identity profiles, and GPG/SSH signing toggles.
- **LFS**: track/untrack, locks, pull/push.
- **Forge**: GitHub only, through the `gh` CLI (list, create, CI checks).
- **Scale engineering**: a `watchStamp` fingerprint plus notify long-polling instead of busy polling, capped diff and status output, and benchmarks against raw `git`.

## Gaps and rough edges (verified in code)

- **No per-file history** (`log --follow`) and **no pickaxe/code search** (`-S`/`-G`). Blame exists.
- **Worktrees and submodules are mostly read-only.** Worktrees are listed but cannot be added from the UI. Submodules support status and update only.
- **No in-app credential prompt.** Git runs with `GIT_TERMINAL_PROMPT=0` and no askpass, so HTTPS remotes need a configured credential helper and SSH keys need an agent. Otherwise network operations fail instead of asking.
- **Terminal is a non-interactive command runner**, not a pty.
- **No side-by-side diff view.** Diffs are unified only.
- **No external diff or merge tool hand-off**, no git-flow, no patch export or apply (`format-patch`/`am`), no GitLab, Bitbucket, or Azure DevOps, and no signature verification display.
- **History cap of 5000 commits** in the graph. Very large repos (kernel-scale) are untested. The benchmarks use synthetic repos of up to 2,500 commits plus a 3,150-commit real repo.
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
| Commit graph | ● (5000-commit cap) | ● | ● | ● | ● | ● | ● | ● |
| Hunk / line staging | ● | ● | ● | ● | ● | ● | ● | ● |
| Conflict editor | ◐ (young) | ◐ | ● | ◐ | ● | ◐ (external tool) | ● | ● |
| Interactive rebase | ● (board) | ● | ● | ○ | ● | ◐ | ◐ | ● |
| Drag-and-drop ops on graph | ● | ○ | ◐ | ○ | ● | ○ | ○ | ● |
| Undo / redo | ◐ (selected ops) | ● (most ops) | ○ | ○ | ● | ○ | ◐ | ● |
| Bisect | ● | ○ | ○ | ○ | ○ | ○ | ○ | ○ |
| File history / pickaxe search | ○ | ● | ● | ● | ● | ● | ● | ● |
| Blame | ● | ● | ● | ● | ● | ● | ● | ● |
| Side-by-side diff | ○ | ? | ● | ● | ● | ● | ● | ● |
| Worktrees | ◐ (list) | ● | ● | ○ | ● | ○ | ○ | ● |
| Submodules | ◐ | ? | ● | ● | ● | ● | ● | ● |
| Git LFS | ● | ○ | ● | ● | ● | ● | ● | ● |
| Integrated terminal | ◐ (no pty) | ● (pty) | ○ | ○ | ● | ○ | ○ | ○ |
| Credential prompting | ○ (helper/agent only) | ? | ● | ● | ● | ● | ● | ● |

### Integrations and extras

| | Trellis | GitCraft | Fork | Gittyup | GitKraken | Sourcetree | Sublime Merge | Tower |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| GitHub PRs | ◐ (via `gh`) | ◐ (via `gh`) | ◐ | ○ | ● | ◐ | ○ | ● |
| GitLab / Bitbucket / Azure | ○ | ◐ (GitLab via `glab`) | ◐ | ○ | ● | ● (Bitbucket) | ○ | ● |
| AI commit assist | ◐ (offline + OpenAI-compatible) | ○ | ○ | ○ | ● | ○ | ○ | ◐ |
| git-flow | ○ | ○ | ● | ○ | ● | ● | ○ | ● |
| Large-repo performance | ◐ (designed for it, lightly proven) | ? | ● | ● | ◐ (Electron overhead) | ◐ | ● (best in class) | ● |
| Signed / notarized builds | ◐ (updater signed, macOS not) | ○ | ● | ● | ● | ● | ● | ● |

`?` means not verified from public material.

## Honest positioning

- **Against Fork, Tower, Sublime Merge, GitKraken, and Sourcetree**: Trellis is not competitive on maturity, polish, edge-case handling, or trust. Those tools have years of bug reports from real users behind them. The closest Trellis gets is breadth on paper. Its distinctive pieces are bisect in the UI, the drag-driven Timeline, LFS locks, and the offline commit assist, and none of them has been tested by real users.
- **Against Gittyup**: Gittyup is the incumbent free Linux GUI. Trellis already has more features (interactive rebase, worktrees, PRs, bisect, undo) and a more modern look, but Gittyup is far more proven. Recommending Trellis over it today would be premature.
- **Against GitCraft**: this is the fair comparison. Both are weeks-old, Rust-based, free, cross-platform alphas aiming at the same space. GitCraft has a real pty terminal, file history and code search, GitLab support, and broader undo, plus a small early community (hundreds of stars, outside contributors). Trellis has LFS, bisect, sparse-checkout, signing settings, the Timeline drag model, and more release infrastructure (auto-update, CI matrix, Flatpak/Arch packaging). Neither is clearly ahead. Both would fail a "use it at work every day" test today.
- **Linux niche**: Fork, Tower, and Sourcetree do not run on Linux. A free, modern-feeling, Linux-first client is a real gap that Trellis can fill, with Sublime Merge (paid) and GitKraken (subscription, Electron) as the main competition there.

## What would move Trellis from alpha to beta

1. **Close everyday gaps**: file history (`--follow`), pickaxe search, side-by-side diff, a credential/askpass prompt, and adding and removing worktrees.
2. **Test the UI**: end-to-end tests (e.g. WebDriver via `tauri-driver`) for stage → commit → push, conflict resolution, and rebase. Today only the core is tested.
3. **Security pass**: audit every `innerHTML` and `runShell` path, keep the CSP strict, and add a threat note for "opening an untrusted repository".
4. **Slow the version counter** and adopt a real stability policy (settings and storage migration, a changelog of breaking changes).
5. **Real-world dogfooding**: kernel- or Chromium-scale repos, and lift or page past the 5000-commit graph cap.
6. **Distribution trust**: Flathub, macOS notarization, Windows code signing.
7. **Users**: get outside people filing issues. Until that happens, "works" means "works on the maintainer's machine".
