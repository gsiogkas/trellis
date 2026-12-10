# Large repositories

Trellis is built to stay responsive on repositories with hundreds of thousands of commits. Numbers below were measured on this machine (Linux, release build).

## What stays bounded

- History opens with 300 commits; scrolling fetches 1 000 more at a time, continuing the graph lanes from the previous page. Up to 100 000 commits stay loaded; past that, the message / code / file search reaches the rest of history.
- A refresh (manual or automatic) re-reads only the first page. Pages you scrolled to stay as long as no branch or tag moved.
- Diffs and status output are capped so a huge file cannot pin the process.
- File search waits for two characters and returns a capped list.
- Auto-refresh uses a cheap `watchStamp` fingerprint instead of a full workspace poll every tick.
- Blame and the commit graph are virtualized in the UI.

## Measured: history paging

`cargo run -p trellis-core --release --example bench_paging -- <repo>` (or `--synthetic 300000 [--commit-graph]` to build a 300k-commit test repository under `target/bench-repos/`). Core timings, no UI:

| Repository | Commits | commit-graph | Open (status, refs, first 300) | Each further page of 1 000 | Refresh while deep |
| --- | ---: | :---: | ---: | ---: | ---: |
| OpenCV | 39 569 | no | 391 ms | 215 ms | 406 ms |
| Synthetic | 307 499 | no | 1 043 ms | 904 ms | 1 040 ms |
| Synthetic | 307 499 | yes | 288 ms | 156 ms | 303 ms |

Page cost does not grow with depth: walking 200 pages down to 200 000 commits, the slowest page was within 15% of the average (with commit-graph: 156 ms average, 177 ms slowest). In the browser UI on the 300k repository with a commit-graph: first page in about 0.9 s from Open, each further page about 0.3 s including rendering, scrolling stays at frame rate with 50 000 rows loaded, and the JavaScript heap holds about 2.6 KB per loaded commit (133 MB at 50 000), which is why at most 100 000 are kept.

**Write a commit-graph.** Without one, Git must walk the whole history to order it topologically, so every page of a 300k-commit repository costs about 0.9 s instead of 0.15 s. Git writes one during `git gc` / `git maintenance` when `gc.writeCommitGraph` is on (the default), but a fresh clone or a repository that never ran `gc` has none. In a terminal:

```bash
git commit-graph write --reachable
# or keep it current automatically:
git maintenance start
```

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
