# Large repositories

Trellis is built to stay responsive on trees with thousands of commits.

## What stays bounded

- History loads in pages of 300 commits (scroll loads more, up to 5000).
- Diffs and status output are capped so a huge file cannot pin the process.
- File search waits for two characters and returns a capped list.
- Auto-refresh uses a cheap `watchStamp` fingerprint instead of a full workspace poll every tick.

## Demo: Luxonis DepthAI

A practical local demo is the DepthAI SDK checkout already used in the CVRLab OSS tree:

```text
/devel/dev/oss/depthai
```

That repository has on the order of **3,000 commits**. Open it from the Trellis welcome screen (paste the path, or pick it from Recents after the first open).

What to try:

1. Open `/devel/dev/oss/depthai`.
2. Scroll the history list — the graph virtualizes; more pages load near the bottom.
3. Toggle **All branches** / **This branch**.
4. Type a filter in the history search, then press Enter for a full-history grep.
5. Edit a tracked file in another editor; within about two seconds the Changes list should update without pressing Refresh.

If you do not have that tree locally, any multi-thousand-commit clone works. Prefer a repo you already keep on disk so the demo does not wait on a network clone.
