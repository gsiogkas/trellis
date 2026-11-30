# Large repositories

Trellis is built to stay responsive on trees with thousands of commits.

## What stays bounded

- History loads in pages of 300 commits (scroll loads more, up to 5000).
- Diffs and status output are capped so a huge file cannot pin the process.
- File search waits for two characters and returns a capped list.
- Auto-refresh uses a cheap `watchStamp` fingerprint instead of a full workspace poll every tick.
- Blame and the commit graph are virtualized in the UI.

## Demo: Luxonis DepthAI

The recommended local demo is the DepthAI SDK checkout already used in the CVRLab OSS tree:

```text
/devel/dev/oss/depthai
```

That repository has **3,150 commits** (measured on this machine). Open it from the Trellis welcome screen (paste the path, or pick it from Recents after the first open).

### What to try

1. Open `/devel/dev/oss/depthai`.
2. Scroll the history list — the graph virtualizes; more pages load near the bottom.
3. Toggle **All branches** / **This branch**.
4. Type a filter in the history search, then press Enter for a full-history grep.
5. Open a file from a commit and switch **Blame**.
6. Edit a tracked file in another editor; within about two seconds the Changes list should update without pressing Refresh.

### Measured timings

For synthetic small / medium / large fixtures plus Trellis-vs-git workflow tables, see [benchmarks.md](benchmarks.md):

```bash
npm run bench:workflows
```

Single-repo probe (debug or release):

```bash
cargo run -p trellis-core --release --example bench_repo -- /devel/dev/oss/depthai
```

Sample output from this machine (debug profile, dirty worktree with hundreds of changed paths):

| Call | Time |
| --- | --- |
| `watchStamp` | ~90 ms |
| `workspace` (300 commits, all refs) | ~350 ms |
| `log` 1200 commits | ~70 ms |

Release builds are faster. The important ratio is that auto-refresh polls `watchStamp`, not a full `workspace`, so background edits stay cheap even when status is expensive.

If you do not have DepthAI locally, any multi-thousand-commit clone works. Prefer a repo you already keep on disk so the demo does not wait on a network clone. Detectron2 at `/devel/dev/oss/detectron2_repo` (~1,300 commits) is a smaller alternative.
