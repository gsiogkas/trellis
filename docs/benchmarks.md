# Workflow benchmarks

Trellis times large Git operations against the **system `git` floor** and optional **competitor players** (lazygit, gitui, manual JSON for Fork / GitKraken / …). Interactive GUI paint time for closed apps is out of scope unless you paste timings; these numbers measure the round-trips that dominate open, refresh, history, blame, and diff.

## Fixtures

Synthetic repos under `target/bench-repos/` (gitignored via `target/`):

| Size | Commits | Files | Branches | Tags | Dirty paths |
| --- | ---: | ---: | ---: | ---: | ---: |
| small | 50 | 24 | 2 | 2 | 6 |
| medium | 500 | 120 | 6 | 8 | 40 |
| large | 2 500 | 400 | 12 | 20 | 120 |

If `/devel/dev/oss/depthai` or `detectron2_repo` exist, they are timed as real-world anchors too.

## Make-up workflows

| Workflow | What it models | Trellis API | git baseline |
| --- | --- | --- | --- |
| `open_workspace` | Open folder / full refresh | `workspace(300, all)` | `status` + `log -n 300` + branch/tag/remote/stash |
| `auto_refresh` | Background poll while idle | `watchStamp` | full Trellis `workspace` (naive GUI poll) |
| `history_page` | First history screen | `log_commits(300)` | `log -n 300` (all refs) |
| `history_deep` | One 1 200-commit history read | `log_commits(1200)` | `log -n 1200` |
| `inspect_commit` | Select a commit | `commit_files` | `diff-tree --name-status` |
| `view_diff` | Open a changed file | `diff` | `git diff -- path` |
| `blame_file` | Blame view | `blame` | `blame --line-porcelain` |
| `find_file` | File search | `list_files` | `ls-files` |
| `search_history` | History filter Enter | `log_commits` + grep | `log --grep` |
| `branch_sidebar` | Branches / tags panel | `branches` + `tags` + `remotes` | `for-each-ref` + `remote -v` |

Each cell is the **median of 5 runs** after one warmup, **release** profile.

Since 0.31.0-alpha.6 scrolling does not re-read history: it fetches 1 000-commit pages with `logPage`. Paging on large repositories (40k real, 300k synthetic, with and without a commit-graph) has its own bench, `bench_paging`; numbers are in [large-repos.md](large-repos.md#measured-history-paging).

## Run

**Windows (turn-key, including trial GUIs):** see [benchmarks-windows.md](benchmarks-windows.md)

```powershell
pwsh -File .\scripts\windows\Bench-All.ps1 -PullAnchors -GuiCompetitors
```

**Linux / macOS / any Cargo host:**

```bash
npm run bench:workflows
# or
cargo run -p trellis-core --release --example bench_suite -- --all --markdown
```


Flags:

- `--prepare` — build/cache fixtures only
- `--run` — time only (fixtures must exist)
- `--all` — prepare + run (default via npm script)
- `--markdown` — print Markdown tables for pasting into notes
- `--players=trellis,git,lazygit,gitui,fork` — column set (default: trellis + git + discovered adapters)

Override fixture location with `TRELLIS_BENCH_ROOT=/path`.

## Competitors

Yes — add them as **players**:

| Kind | How |
| --- | --- |
| Built-in | `trellis`, `git` |
| On-PATH TUIs | drop/adapt `scripts/bench-players/lazygit` / `gitui` (auto-detected when installed) |
| Fork / GitKraken / Desktop | paste stopwatch/profiler ms into JSON → `TRELLIS_BENCH_MANUAL=…` |

```bash
# Auto-detect lazygit + gitui if installed; most TUI cells skip without a TTY
npm run bench:workflows -- --run --players=trellis,git,lazygit,gitui --markdown

# GUI competitors via JSON (see scripts/bench-players/manual.example.json)
TRELLIS_BENCH_MANUAL=scripts/bench-players/manual.example.json \
  npm run bench:workflows -- --run --players=trellis,git,fork,gitkraken --markdown
```

Adapter protocol and JSON shape: [scripts/bench-players/README.md](../scripts/bench-players/README.md).

Single-repo probe (no fixtures):

```bash
cargo run -p trellis-core --release --example bench_repo -- /path/to/repo
```

## How to read the ratio

- **≈1×** — Trellis stays near the git floor (parse + graph work is cheap).
- **`auto_refresh` ≪ status** — intentional: the UI polls `watchStamp`, not a full workspace, so other apps that re-status every tick look slower on large dirty trees.
- **`open_workspace` ≥ git** — Trellis also builds the commit graph and typed snapshot; still one open, not a poll.

Closed GUIs are not automated (no public workflow API). Use the `manual` JSON path above, or treat the `git` column as the shared backend floor they also pay.

## Sample results

Captured on this machine (`npm run bench:workflows`, release, Linux). Re-run and replace after read-path changes. For `auto_refresh`, the second column is a full Trellis `workspace` (naive poll), not raw git.

### large (2 500 commits / 400 files / 120 dirty)

| Workflow | Trellis | git / full | vs |
| --- | ---: | ---: | ---: |
| `open_workspace` | 127 ms | 21 ms | 6.1× |
| `auto_refresh` | 94 ms | 125 ms workspace | **0.75×** |
| `history_page` | 46 ms | 8 ms | 5.6× |
| `history_deep` | 64 ms | 12 ms | 5.3× |
| `blame_file` | 77 ms | 23 ms | 3.3× |

### real:depthai

| Workflow | Trellis | git / full | vs |
| --- | ---: | ---: | ---: |
| `open_workspace` | 188 ms | 43 ms | 4.4× |
| `auto_refresh` | 94 ms | 175 ms workspace | **0.54×** |
| `history_page` | 78 ms | 24 ms | 3.2× |
| `history_deep` | 79 ms | 25 ms | 3.2× |

**Reading the ratios:** Trellis always pays parse + graph on top of raw git (typically a few×). Absolute times stay flat as history grows because pages are capped at 300 / 1200. The competitive win vs GUIs that rebuild the whole sidebar every tick is `auto_refresh`: `watchStamp` is about half to three-quarters the cost of a full `workspace` on these trees.
