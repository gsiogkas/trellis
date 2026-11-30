# Using Trellis

Install packaged builds with [install.md](install.md). The shell layout (ribbon, sidebar menu, dense file tree and changes lists, framed editor) is described in [design.md](design.md) and should stay stable across versions. Shipped features and the roadmap are in [roadmap.md](roadmap.md).

## Open, clone, or init

On the welcome screen, paste a repository folder and choose **Open**. **Browse** is available in the desktop app. If the folder is not a Git repository, Trellis stays on the welcome screen and offers to **Initialize** it (no crash, previous repo kept if one was already open).

**Clone** needs a Git URL and an empty destination folder. **Init** creates a repository with `main` as the first branch.

Recent folders are listed under the form. Opening a folder inside a work tree jumps to the repository root.

## History

The center list is the commit graph for all branches, tags, and remotes. Drag the divider to give more room to the diff.

- Select **Working copy** when you have uncommitted changes.
- Select a commit to see the files it changed. The diff is read-only.
- With a file selected, switch **Diff** / **Blame**. Blame shows author and commit per line; click a line to jump to that commit. Long files are virtualized and capped.
- Image paths (PNG, JPEG, GIF, WebP, BMP, SVG, ICO) open a **visual diff**: before and after side by side (index vs working tree, HEAD vs staged, or parent vs commit). Files over 8 MB are skipped.
- **All branches** / **This branch** changes the scope. Refresh loads the next page when you scroll to the end (up to 5000 commits).
- Use the history bar search to filter what is already loaded. Press Enter to search the rest of history. **Clear** returns to the graph.

The graph is hidden while a filter is active so lanes are not drawn across missing rows.

## File explorer

The left sidebar lists **Files**, **Branches**, **Tags**, and the other views as a vertical menu. **Files** is a dense tree: expand folders, click a file for its diff, double-click or right-click → **Edit** to open the editor. Status badges appear on dirty paths. Search (two or more characters) filters tracked files without loading the whole tree up front.

## Changes and commits

The right column is a changes explorer grouped into **Conflicts**, **Staged**, **Unstaged**, and **Untracked**.

- Tick checkboxes to multi-select, then **Stage** / **Unstage** from the pick bar.
- Or use **Stage** / **Unstage** / **Stage all** on a section or file.
- Open a file to read the diff. If it is both staged and unstaged, switch **Unstaged** and **Staged**.
- **Stage hunk** / **Unstage hunk** applies just that hunk.
- Click changed lines (`+` / `−`) to select them, then **Stage lines** / **Unstage lines**.
- **Discard** throws away uncommitted work in that path (asks first).
- Conflicted files offer **Current** (ours) and **Incoming** (theirs).

When you stage files, Trellis suggests a commit message. Keep it, edit it, or press **Suggest** again. **Ask model** uses the configured provider when a key is set. The first line should stay within 72 characters. **Amend** replaces the latest commit. Ctrl+Enter commits.

**Insight** on the ribbon briefs the branch, recent history, and dirtiness. See [AI assistance](ai.md).

## Edit a file

From the file explorer, the center **Edit** tab, or the command palette (**Edit file**), open a text file in the center frame (default) or a modal (Settings → Open files in). Save writes the working tree; Trellis refreshes so the change shows in Changes. Binary and oversized files stay outside the editor. In the editor: **Ctrl/Cmd+S** save, **Ctrl/Cmd+Z** undo, **Ctrl/Cmd+Shift+Z** (or **Ctrl+Y**) redo. Syntax highlighting is not included yet.

## Terminal

**Terminal** in the center pane (or the ribbon) runs a non-interactive shell command in the repository folder and shows stdout/stderr. There is a 60s timeout; output is capped. This is not a full PTY — use your system terminal for interactive tools.

## Branches, tags, stashes, remotes

Pick a view from the left sidebar menu.

- **Branches**: click to check out. **New branch** can switch immediately. Delete is refused for the branch you are on.
- **Tags**: click to show that commit. Annotated tags use the message field; an empty message creates a lightweight tag.
- **Stashes**: Stash, Apply, Pop, Drop.
- **Remotes**: Fetch one remote. Add a remote from the terminal with `git remote add`; Trellis will show it after Refresh.
- **Worktrees**: click a linked checkout to open it. **New worktree** creates a sibling folder (absolute path) and an optional new branch. **Remove** deregisters a worktree (forced if the folder still has local changes).
- **Files**: search tracked paths. Nothing is listed until you type at least two characters.
- **Submodules**: lists submodule paths and status. **Update** / **Update all** run `git submodule update --init --recursive`. Click a path to open that checkout as a repository.
- **LFS**: lists track patterns, locks, and tracked paths (when git-lfs is installed). **Track…** adds a pattern (optional lockable). **Untrack** / **Lock** / **Unlock** act on a row. **Pull** / **Push** run `git lfs pull` and `git lfs push --all`.
- **Reflog**: recent HEAD movements. Click an entry to inspect that commit.

## Ribbon

The top ribbon is the main action strip (Fork-style, Trellis-branded):

- **Fetch** / **Pull** / **Push** (or **Publish**) / **Stash**
- Repo name and branch pill (opens Branches); **New Branch**
- **Open**, **Commands**, **Insight**, **Theme**, **Refresh**, **Undo**

## Fetch, pull, push, stash

Ribbon actions light up in the accent color when they can run, and stay muted/disabled otherwise.

**Fetch** prunes remote-tracking branches (needs a remote). **Pull** uses your Git `pull` settings, including rebase-if-configured (needs an upstream). **Push** updates the upstream when you are ahead; if the branch has no upstream, the button says **Publish** and runs `git push -u`.

**Stash** is enabled when the worktree is dirty. **Pop** applies and removes the latest stash when one exists. **Stashes** opens the sidebar list for Apply / Pop / Drop per entry, plus **Stash +untracked** and **Pop latest**.

Ahead and behind counts sit on the branch pill when an upstream exists.

## Other history actions

With a commit selected:

- **Copy hash**
- **Cherry-pick** onto the current branch
- **Revert** with a new commit
- **Check out** detaches HEAD at that commit
- **Rebase onto…** opens an interactive rebase plan for commits after that base

**Interactive rebase** (command palette or commit detail) opens a picker over loaded history — click the base commit (filter by subject / author / hash / ref). Then adjust pick / reword / edit / squash / fixup / drop, reorder, and start. While a rebase is paused, the Changes panel shows Continue / Skip / Abort.

**Bisect** (command palette) asks for a bad commit and a known-good ancestor, then checks out midpoints. Use Good / Bad / Skip in the Changes banner (or Mark good / Mark bad on a selected commit). When Git finds the first bad commit, Reset to leave bisect mode.

**Undo** (also in the command palette) runs `git reset --soft HEAD~1`. The commit is removed locally and the changes stay staged. It does not update the remote.

## Keyboard

| Shortcut | Action |
| --- | --- |
| Ctrl/Cmd+K | Command palette |
| Ctrl/Cmd+O | Open a repository |
| Ctrl/Cmd+Enter | Commit |
| Ctrl/Cmd+S | Save (editor) |
| Ctrl/Cmd+Z / Shift+Z | Undo / redo (editor) |
| Enter in the history search | Search all history |
| Escape | Close the palette or dialog (not while typing in the editor) |

## Themes

**Theme** in the toolbar cycles **dark**, **light**, **slate**, and **forest**. The choice is remembered in this browser or webview. The command palette also advances the theme.

## Desktop updates

In the packaged desktop app, **Settings → Check for updates** (or the command palette) asks the configured release feed for a newer signed build. If one is available you can download, install, and restart. The browser / `npm run server` workflow does not update itself.

## Auto-refresh

While a repository is open, Trellis polls a cheap fingerprint of HEAD, the index, and worktree dirtiness about every 1.5 seconds. When that fingerprint changes (an edit in another editor, a terminal commit, a fetch), the workspace reloads without a full busy banner. **Refresh** and returning focus to the window still force a reload.
