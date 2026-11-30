# Design lock (v0.10.2+)

This is the locked look-and-feel. Prefer new features that fit it. Do not redesign chrome, spacing, or icon placement unless the user asks.

## Shell

- **Ribbon** at the top: large labeled icons (Fetch, Pull, Push/Publish, Stash, Pop, Stashes; repo + branch + New Branch; Open, Commands, Insight, Theme, Refresh, Undo). Icons live here, not as decoration on every list row.
- **Ready actions** use the accent tint on ribbon / mini / btn controls when the action can run; unavailable actions stay muted and disabled.
- **Vertical sidebar menu**: Files, Branches, Tags, Stashes, Remotes, LFS, Worktrees, Reflog — one selected row with icon, label, optional count. Not wrapping pills.
- **Center**: history (with its own filter bar) above a splitter, then a framed pane: Diff / Blame / Edit / Terminal.
- **Right**: Changes explorer (Conflicts / Staged / Unstaged / Untracked) and commit box.
- **Status bar** at the bottom.

## Density and lists

- File tree rows are **dense** (~22px), one line each: chevron/type icon + **visible name** + optional status badge.
- Changes / commit file lists on the right are the same density: status letter + path on one 22px row (actions stay on the row, not stacked).
- Tree and file-list names must stay readable: row flex is **horizontal**; never column-stack icons above names inside a fixed-height row.
- Edit opens via **double-click** or **right-click → Edit**, not a per-row Edit button.
- **Context menus** (right-click) on History, Changes, Files, and sidebar lists expose compatible Git actions (cherry-pick, revert, reset, switch, stash apply/pop/drop, …). Keep them dense text menus — no decorative row icons.
- Diff/blame lines have **no thick borders** between rows (reset button chrome: `border: 0`, no default appearance).

## Editor and terminal

- Prefer the **center frame** for Edit (same chrome as Diff/Blame). Modal remains available via Settings → “Open files in”.
- Framed editor: chrome header, path row, bordered code pane — not an unframed floating textarea.
- **Terminal** lives in the same frame: non-interactive command runner (repo cwd, captured output, timeout). Use a system terminal for interactive prompts.

## Themes

- Tokens live on `:root` / `[data-theme]`: `--bg`, `--bg-raised`, `--bg-sunken`, `--line`, `--text`, `--muted`, `--accent`, `--diff-*`, etc.
- Diff readability uses `--diff-add-bg` / `--diff-del-bg` (and fg), not faint hardcoded rgba overlays.

## Icons

- Ribbon: ~22px stroke icons with labels under.
- Sidebar nav and tree: ~12–14px.
- Prefer status **letters** in change lists over heavy per-file glyphs.

## Process

Ship features one commit at a time with tests where they touch Rust, docs, changelog, and a matching version tag. Keep UI changes incremental and aligned with this document.
