# Using Trellis

## Open, clone, or init

On the welcome screen, paste a repository folder and choose **Open**. **Browse** is available in the desktop app.

**Clone** needs a Git URL and an empty destination folder. **Init** creates a repository with `main` as the first branch.

Recent folders are listed under the form. Opening a folder inside a work tree jumps to the repository root.

## History

The center list is the commit graph for all branches, tags, and remotes. Drag the divider to give more room to the diff.

- Select **Working copy** when you have uncommitted changes.
- Select a commit to see the files it changed. The diff is read-only.
- With a file selected, switch **Diff** / **Blame**. Blame shows author and commit per line; click a line to jump to that commit. Long files are virtualized and capped.
- **All branches** / **This branch** changes the scope. Refresh loads the next page when you scroll to the end (up to 5000 commits).
- Type in the search box to filter what is already loaded. Press Enter to search the rest of history. **Clear** returns to the graph.

The graph is hidden while a filter is active so lanes are not drawn across missing rows.

## Changes and commits

The right column lists unstaged, staged, and untracked files.

- **Stage** / **Unstage** a file, or **Stage all** / **Unstage all**.
- Open a file to read the diff. If it is both staged and unstaged, switch **Unstaged** and **Staged**.
- **Stage hunk** / **Unstage hunk** applies just that hunk.
- Click changed lines (`+` / `−`) to select them, then **Stage lines** / **Unstage lines** (toolbar or the hunk button). Context lines stay put.
- **Discard** throws away uncommitted work in that path. Trellis asks first. This cannot be undone.
- Conflicted files offer **Current** (ours) and **Incoming** (theirs). During a rebase, Git swaps those names.

Write a message and choose **Commit**. The first line should stay within 72 characters. **Amend** replaces the latest commit. Ctrl+Enter commits from the message box.

**Draft message** fills the box from the local assistant. **Explain** describes the change in a short paragraph. **Ask model** is enabled only when an API key is available. **Insight** in the toolbar briefs the branch, recent history, and dirtiness. See [AI assistance](ai.md).

## Edit a file

From the **Files** tab, the diff toolbar, or the command palette (**Edit file**), open a text file inside the repository. Save writes the working tree; Trellis refreshes afterward so the change shows up in the Changes list. Binary and oversized files stay outside the editor.

## Branches, tags, stashes, remotes

The left column switches between these lists.

- **Branches**: click to check out. **New branch** can switch immediately. Delete is refused for the branch you are on.
- **Tags**: click to show that commit. Annotated tags use the message field; an empty message creates a lightweight tag.
- **Stashes**: Stash, Apply, Pop, Drop.
- **Remotes**: Fetch one remote. Add a remote from the terminal with `git remote add`; Trellis will show it after Refresh.
- **Worktrees**: click a linked checkout to open it. **New worktree** creates a sibling folder (absolute path) and an optional new branch. **Remove** deregisters a worktree (forced if the folder still has local changes).
- **Files**: search tracked paths. Nothing is listed until you type at least two characters.
- **Reflog**: recent HEAD movements. Click an entry to inspect that commit.

## Fetch, pull, push

**Fetch** prunes remote-tracking branches. **Pull** uses your Git `pull` settings, including rebase-if-configured. **Push** updates the upstream. If the branch has no upstream, the button says **Publish** and runs `git push -u`.

Ahead and behind counts sit on the branch pill when an upstream exists.

## Other history actions

With a commit selected:

- **Copy hash**
- **Cherry-pick** onto the current branch
- **Revert** with a new commit
- **Check out** detaches HEAD at that commit

**Undo** (also in the command palette) runs `git reset --soft HEAD~1`. The commit is removed locally and the changes stay staged. It does not update the remote.

## Keyboard

| Shortcut | Action |
| --- | --- |
| Ctrl/Cmd+K | Command palette |
| Ctrl/Cmd+O | Open a repository |
| Ctrl/Cmd+Enter | Commit |
| Enter in the history search | Search all history |
| Escape | Close the palette or dialog |

## Themes

**Theme** in the toolbar cycles **dark**, **light**, **slate**, and **forest**. The choice is remembered in this browser or webview. The command palette also advances the theme.

## Auto-refresh

While a repository is open, Trellis polls a cheap fingerprint of HEAD, the index, and worktree dirtiness about every 1.5 seconds. When that fingerprint changes (an edit in another editor, a terminal commit, a fetch), the workspace reloads without a full busy banner. **Refresh** and returning focus to the window still force a reload.
