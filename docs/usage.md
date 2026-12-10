# Using Trellis

Install packaged builds with [install.md](install.md). The shell layout (compact toolbar, Working copy / History modes, dense lists that breathe a little on Full HD, framed editor) is described in [design.md](design.md). Shipped features and the roadmap are in [roadmap.md](roadmap.md).

## Open, clone, or init

On the welcome screen, paste a repository folder and choose **Open**. **Browse** is available in the desktop app. If the folder is not a Git repository, Trellis offers to **Initialize** it (branch `main`). From the desktop binary you can also pass a path:

```bash
trellis .
trellis /path/to/project
```

If that folder is a Git repo, Trellis opens it. If not, you get **Initialize** or **Quit**.

**Clone** needs a Git URL and an empty destination folder. **Init** creates a repository with `main` as the first branch.

Recent folders are listed under the form. Opening a folder inside a work tree jumps to the repository root. Open repos also appear as **tabs** at the top so you can switch without losing the list.

### Trusting a repository

If a repository's own `.git/config` or hooks can run commands (for example `core.fsmonitor`, a filter driver, or a hook script), Trellis lists them and asks **Trust and open** or **Don't open** before running Git there. Repositories you cloned yourself never ask. The answer is remembered until those commands change. See [security.md](security.md) for why.

## Workspace modes

The middle column switches between **Working copy** and **History**. The right pane is **Timeline** / Diff / Blame / Edit / Terminal. Opening History prefers the wide **Timeline** canvas (avatars, lane rails, quick actions); pick a changed-file chip or **Diff** to inspect a path.

### Working copy

Stage & commit lives here: **Conflicts**, **Staged**, **Unstaged**, and **Untracked**.

- Tick checkboxes to multi-select, then **Stage** / **Unstage** from the pick bar.
- Or use **Stage** / **Unstage** / **Stage all** on a section or file.
- Open a file to read the diff on the right. If it is both staged and unstaged, switch **Unstaged** and **Staged**.
- **Stage hunk** / **Unstage hunk** applies just that hunk.
- Click changed lines (`+` / `−`) to select them, then **Stage lines** / **Unstage lines**.
- **Discard** throws away uncommitted work in that path (asks first).
- Conflicted files offer **Merge…** (ours / theirs / base / editable result), plus **Current** (ours) and **Incoming** (theirs).

When you stage files, Trellis suggests a commit message (summary + optional description). Keep it, edit it, or press **Suggest** again. **Ask model** uses the configured provider when a key is set. The first line should stay within 72 characters. **Amend** replaces the latest commit. Ctrl+Enter commits; Ctrl+Shift+Enter commits and pushes.

### History

The History tab shows the commit graph for all branches, tags, and remotes.

- Select a commit to see its files under the list; the diff opens on the right (read-only).
- With a file selected, switch **Diff** / **Blame**. Blame shows author and commit per line; click a line to jump to that commit.
- Image paths (PNG, JPEG, GIF, WebP, BMP, SVG, ICO) open a **visual diff**. Files over 8 MB are skipped.
- **All branches** walks every ref (`git log --all --topo-order`) so side branches open graph lanes; **This branch** is the current line only.
- Scroll loads more commits, 1 000 at a time, up to 100 000; search reaches anything older. Large repositories page much faster with a commit-graph (see [large-repos.md](large-repos.md)).
- The history search has three modes (the picker beside the box):
  - **Message** filters loaded commits as you type; Enter searches the rest of history (`git log --grep`).
  - **Code** lists commits that add or remove the text on Enter (`git log -S`, the "pickaxe"). Use it to find when a function or string appeared or disappeared.
  - **File** shows one file's history on Enter, following renames (`git log --follow`). Right-click a file in Changes, Files or a commit's file list → **File history** fills this in, as does the **History** button beside a commit's files.
- **Clear** restores the full list. Lane connectors can look incomplete while a filter is active. Code and File need system Git (not the libgit engine).
- Right-click a commit for cherry-pick, revert, checkout, reset, and related actions.

## File explorer

The left **icon rail** picks **Files**, **Branches**, **Tags**, and the other views; the panel beside it shows that view. **Files** is a dense tree: expand folders, click a file for its diff, double-click or right-click → **Edit**. Status badges appear on dirty paths. Search (two or more characters) filters tracked files.

## Edit a file

From the file explorer, the **Edit** tab in the main pane, or the command palette (**Edit file**), open a text file in the frame (default) or a modal (Settings → Open files in). Save writes the working tree; Trellis refreshes so the change shows in Working copy. Binary and oversized files stay outside the editor. The editor and Diff use lightweight syntax coloring. In the editor: **Ctrl/Cmd+S** save, **Ctrl/Cmd+Z** undo, **Ctrl/Cmd+Shift+Z** (or **Ctrl+Y**) redo. On Diff, toggle **Whole file** for a full tinted view instead of hunk headers. **Unified** / **Split** switches between one column and old-left / new-right columns (remembered across sessions); in Split, click a red or green line to pick it for line staging, as in Unified.

## Terminal

**Terminal** in the main pane runs a non-interactive shell command in the repository folder and shows stdout/stderr (60s timeout; output capped). The toolbar **Folder** / **Editor** / **Terminal** buttons open the repo in the file manager, VS Code, or a system terminal. Use those for interactive prompts and REPLs.

## Stats

The **Stats** sidebar shows repository totals (commits, merges, contributors, local/remote branches, tags) and a commit heatmap (author dates, all refs). Choose **1–10 years** of history, hover a day for a short commit preview, then click to list and open commits.

## Beginner tips

Settings → **Show beginner tips (?)** (on by default) places clickable **?** marks near Working copy / History, Stage & commit, Branches, and Stats. Each tip calls out the action and common pitfalls; turn the setting off when you no longer want them.

## Branches, tags, stashes, remotes

Pick a view from the left rail.

- **Branches**: click to check out. **New branch** can switch immediately. Context menu: Rename, Rebase onto…, Delete (refused for the branch you are on).
- **Tags**: click to show that commit. Annotated tags use the message field; an empty message creates a lightweight tag.
- **Stashes**: Stash, Stash +untracked, Snapshot (keeps WIP), Apply/Restore, Pop, Drop. Snapshot rows are labeled in the list.
- **Remotes**: Fetch one remote. Add a remote from the terminal with `git remote add`; Trellis will show it after Refresh.
- **Worktrees**: click a linked checkout to open it. **New worktree** creates a sibling folder (absolute path) and an optional new branch. **Remove** deletes the worktree folder and unregisters it (the branch stays). If the folder has uncommitted or untracked files, Trellis stops and asks a second time before deleting them.
- **Files**: search tracked paths. Nothing is listed until you type at least two characters.
- **Submodules**: lists submodule paths and status. **Update** / **Update all** run `git submodule update --init --recursive`. Click a path to open that checkout as a repository.
- **LFS**: lists track patterns, locks, and tracked paths (when git-lfs is installed). **Track…** adds a pattern (optional lockable). **Untrack** / **Lock** / **Unlock** act on a row. **Pull** / **Push** run `git lfs pull` and `git lfs push --all`.
- **Reflog**: recent HEAD movements. Click an entry to inspect that commit.

## Toolbar

The top toolbar is the main action strip. Size is **Settings → Toolbar size** (compact icons, comfortable labels, or large ribbon — default large):

- **Fetch** / **Pull** (strategy menu) / **Push** (or **Publish**, plus push-options ▾) / **Stash** / **Pop** / **Snapshot**
- Repo name and branch pill (opens Branches); **New branch**; **vs Upstream** when ahead/behind
- **Open**, **Folder**, **Editor**, **Terminal**, **Commands**, **Insight**, **Theme**, **Refresh**, **Undo**, **Redo**

Drag the vertical grips between the sidebar, Working copy/History column, and Diff to resize panes. In History, drag the grip above the commit detail to resize that block. On a Full HD (or larger) window the type, lists, and Timeline cards scale up a step so the same layout is less cramped; a shorter or narrower window stays dense.

**Insight** briefs the branch, recent history, and dirtiness. See [AI assistance](ai.md). Shortcuts and work profiles live under **Commands** / **Settings**.

## Fetch, pull, push, stash, snapshot

Toolbar actions light up in the accent color when they can run, and stay muted/disabled otherwise.

**Fetch** prunes remote-tracking branches (needs a remote). **Pull** remembers a strategy (default / ff / ff-only / rebase / fetch-all) from the toolbar menu or Settings. **Push** updates the upstream when you are ahead; if the branch has no upstream, the button says **Publish** and runs `git push -u`. The push ▾ menu adds force-with-lease / force / tags (force options ask first).

**Stash** is enabled when the worktree is dirty. **Pop** applies and removes the latest stash when one exists. **Snapshot** parks the same WIP under a labeled stash entry and immediately re-applies it so you keep working. **Stashes** opens the sidebar for Apply / Restore / Pop / Drop, plus **Stash +untracked** and **Snapshot**.

**Undo** / **Redo** walk the action stack (stage/unstage/discard/stash/snapshot, merges, cherry-picks, commits, branch switches). Soft-undo of the latest commit remains available when the stack is empty.

**vs Upstream** (and **Diff vs upstream** in the palette) loads `upstream…HEAD` into the History file list and Diff pane. Clear it by returning to Working copy.

While a merge or cherry-pick is paused, the Changes panel shows Continue / Abort (rebase and bisect keep their own banners).

On the **Timeline**, drag a commit to cherry-pick, Alt-drop to rebase onto, Shift-drop to create a branch, drag a branch chip onto HEAD to merge, or drop the tip onto its parent to squash. Right-click a file in a selected commit to **Restore this version** into the worktree.

Ahead and behind counts sit on the branch pill when an upstream exists.

### Remote logins

Git runs without a terminal, so it cannot ask for a password itself. When **Fetch**, **Pull**, **Push**, **Clone**, LFS pull/push or a submodule update is refused for lack of a login, Trellis asks:

- **HTTPS** remotes: username and password. GitHub, GitLab and most hosts want a personal access token as the password.
- **SSH** remotes whose key is locked and not loaded in an agent: the key passphrase (or the account password).

The operation is retried with what you typed (up to three tries). Trellis does not store it; if you have a Git credential helper (`git config credential.helper`), Git may save a login that worked, as it would in a terminal. To avoid the prompt, set up a credential helper for HTTPS or load your key into `ssh-agent`. A changed or unknown SSH host key is never answered from here: connect once from a terminal to accept it.

Not available in the Flatpak build yet (host Git cannot reach the sandboxed helper); use a credential helper or `ssh-agent` there.

## Other history actions

With a commit selected:

- **Copy hash**
- **Cherry-pick** onto the current branch
- **Revert** with a new commit
- **Check out** detaches HEAD at that commit
- **Rebase onto…** opens an interactive rebase plan for commits after that base

**Interactive rebase** (command palette or commit detail) opens a picker over loaded history — click the base commit (filter by subject / author / hash / ref). Then adjust pick / reword / edit / squash / fixup / drop, reorder, and start. While a rebase is paused, the Changes panel shows Continue / Skip / Abort.

**Bisect** (command palette) asks for a bad commit and a known-good ancestor, then checks out midpoints. Use Good / Bad / Skip in the Changes banner (or Mark good / Mark bad on a selected commit). When Git finds the first bad commit, Reset to leave bisect mode.

The command palette lists **Quick Actions** for the selected commit or file (cherry-pick, stage, discard, …) above the global commands. **Undo last commit** still runs `git reset --soft HEAD~1` when chosen from the palette.

## Keyboard

| Shortcut | Action |
| --- | --- |
| Ctrl/Cmd+K | Command palette |
| Ctrl/Cmd+O | Open a repository |
| Ctrl/Cmd+Enter | Commit |
| Ctrl/Cmd+S | Save (editor) |
| Ctrl/Cmd+Z / Shift+Z | Undo / redo (editor) |
| Enter in the history search | Search all history (message, code, or file mode) |
| Escape | Close the palette or dialog (not while typing in the editor) |

## Themes

**Theme** in the toolbar cycles **dark**, **light**, **slate**, and **forest**. The choice is remembered in this browser or webview. The command palette also advances the theme.

## Desktop updates

In the packaged desktop app, **Settings → Check for updates** (or the command palette) asks the configured release feed for a newer signed build. If one is available you can download, install, and restart. The browser / `npm run server` workflow does not update itself.

## Auto-refresh

While a repository is open, Trellis watches `.git` and recomputes a cheap fingerprint of HEAD, the index, and worktree dirtiness (about every 5 seconds if nothing touches `.git`). When that fingerprint changes (an edit in another editor, a terminal commit, a fetch), the workspace reloads without a full busy banner. **Refresh** and returning focus to the window still force a reload.
