# Trellis

A fast, cross-platform Git client for macOS, Windows, and Linux. Graph-first and dense, in the spirit of Fork, without locking you to one operating system.

**Version 0.13.0** is a working client for everyday Git: a labeled action ribbon, history and the commit graph, a file explorer, a grouped changes explorer, text and visual image diffs, framed Edit and a minimal terminal, Git LFS list/pull/push, blame, file/hunk/line staging, commit with auto-suggested messages, branches, worktrees, tags, stashes, remotes, and fetch / pull / push. Themes cycle dark, light, slate, and forest. Assist covers commit drafts, diff explain, and repository insight; a model can be plugged in when you have an API key.

## Run it

Requirements: Node.js 22+, Rust stable, and Git on your `PATH`. A Linux desktop build also needs WebKitGTK 4.1.

Desktop app:

```bash
npm install
npm run tauri dev
```

Browser, with the local API (useful while developing the interface):

```bash
npm install
npm run server
npm run dev
```

Open `http://127.0.0.1:1420`, paste a repository folder, and choose **Open**. The API listens on `127.0.0.1:4737`.

Day-to-day use is in [docs/usage.md](docs/usage.md). How the pieces fit is in [docs/architecture.md](docs/architecture.md). The assistant is in [docs/ai.md](docs/ai.md). Building and testing is in [docs/development.md](docs/development.md).

## What you can do

- Open, clone, or init a repository. Recent folders are remembered.
- Read a virtualized commit graph for branches, tags, and remotes. Scroll to load more (up to 5000 commits).
- Switch a selected file between **Diff** and **Blame**, or **Edit** a text file in the working tree.
- Cycle **Theme** (dark / light / slate / forest). **Insight** briefs the repo; optionally ask the model.
- Filter the loaded history, or press Enter to search the rest of it.
- Stage and unstage files, hunks, or selected lines; discard a path (after a confirmation); commit or amend.
- Switch, create, and delete branches. List, open, add, and remove linked worktrees.
- Fetch, pull, and push. Publish sets the upstream when a branch has none.
- Stash, tag, cherry-pick, revert, and undo the last local commit (`reset --soft HEAD~1`).
- Pick ours or theirs on a conflicted file, then continue with a commit.
- Draft a commit message offline. **Ask model** calls an OpenAI-compatible endpoint only when you press it and a key is set.

## Still ahead

Interactive rebase, bisect, Git LFS, submodules, and auto-update are not in this release. History pages are bounded so a large repo stays responsive. See [docs/large-repos.md](docs/large-repos.md) for opening a multi-thousand-commit tree.

## Versioning

Semantic versions, annotated tags (`v0.3.0`). See [CHANGELOG.md](CHANGELOG.md).

## License

MIT. See [LICENSE](LICENSE).
