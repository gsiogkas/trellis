# Design (unlocked)

Chrome may evolve when UX clarity improves. Prefer incremental changes that keep density, tokens, and readable lists. Do not invent a new visual language without reason.

## Shell

- **Toolbar / ribbon** (single row, size configurable in Settings: compact / comfortable / large): sync actions (Fetch / Pull / Push / Stash / Pop / Snapshot), repo name + branch + vs Upstream, then Open / Terminal / Commands / Theme / Refresh / Undo. Default is **large** (labeled icons). Icons **scale continuously** with available width; when still too narrow, the ribbon collapses to **Sync / Branch / Tools** menus so actions never overlap.
- **Resizable panes**: drag the vertical splitters between sidebar, Working copy/History, and Diff. History also has a horizontal splitter for the commit detail block. Widths persist in localStorage.
- **Ready actions** keep the accent tint when they can run; unavailable stay muted and disabled.
- **Left sidebar**: icon rail for views (Files, Branches, Tags, Stashes, Remotes, LFS, Submodules, Worktrees, Reflog) plus a dense body panel.
- **Workspace modes** in the middle column:
  - **Working copy** — Changes (Conflicts / Staged / Unstaged / Untracked) + commit box.
  - **History** — commit graph / list (filter + search).
- **Main pane (right)**: **Timeline** (wide history canvas) / Diff / Blame / Edit / Terminal. Timeline is the History wow-surface; Diff remains the file reading surface.
- **Status bar** at the bottom.

Selecting a commit switches to History; selecting Working copy switches back. Context menus stay the place for secondary Git actions.

## Density and lists

- File tree and change lists stay **dense** (~22px at laptop sizes, ~24px on Full HD, ~26px at 1440p+), one line each, horizontal flex so names stay visible.
- Chrome follows the viewport (`dense` / `roomy` / `wide`): type, ribbon, rail, and virtualized History/Timeline rows scale together. Default window 1600×900.
- Prefer status **letters** in change lists over decorative per-row glyphs.
- Edit opens via **double-click** or **right-click**, not a permanent per-row Edit button.
- Diff/blame lines stay borderless (reset button UA chrome).

## Editor and terminal

- Prefer the **main pane** for Edit (modal optional in Settings).
- Terminal is a **non-interactive** command runner (repo cwd, captured output, timeout). Use a system terminal for interactive prompts.

## Themes and icons

- Tokens on `:root` / `[data-theme]` / `[data-ui-fit]`.
- Toolbar icons ~18–24px with ribbon density and viewport fit; sidebar rail ~14px; tree ~12–13px.

## Process

Ship features with docs/changelog/version tags. Keep list density and context-menu actions when rearranging chrome.
