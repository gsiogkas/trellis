# Windows workflow benchmarks (turn-key)

One PowerShell entrypoint prepares **small / medium / large** test repos, runs Trellis vs `git`, and optionally walks you through timing **trial GUIs** (Fork, GitKraken, GitHub Desktop, Sublime Merge).

You do **not** need to upload/download synthetic fixtures: they are generated on the machine. Optional public anchors are cloned from GitHub when you pass `-PullAnchors`.

## What you get

| Piece | Location |
| --- | --- |
| Synthetic repos | `target\bench-repos\small`, `medium`, `large` |
| Optional real clones | `target\bench-repos\real-hello`, `real-express`, `real-typescript` |
| Automated log | `target\bench-results\bench-*.log` |
| GUI stopwatch JSON | `target\bench-results\manual-windows.json` |

Workflows match [benchmarks.md](benchmarks.md) (`open_workspace`, history, blame, diff, …).

## Step-by-step

### 1. Install prerequisites

1. **Git for Windows** — https://git-scm.com/download/win  
2. **PowerShell 7+** — `winget install Microsoft.PowerShell`  
3. **Rust** — https://rustup.rs/ (install, then open a **new** terminal)  
4. Clone Trellis (this repo) wherever you like, e.g. `C:\dev\trellis`

Verify:

```powershell
git --version
pwsh -NoLogo -Command '$PSVersionTable.PSVersion'
cargo --version
```

### 2. (Optional) Install competitor trials

Install any you want to compare (free/trial is fine):

| App | Download |
| --- | --- |
| Fork | https://git-fork.com/ |
| GitKraken | https://www.gitkraken.com/ |
| GitHub Desktop | https://desktop.github.com/ |
| Sublime Merge | https://www.sublimemerge.com/ |

You will open the fixture folders in these apps during the stopwatch phase. No special scripting API is required.

### 3. Run the turn-key script

In PowerShell 7, from the Trellis repo root:

```powershell
cd C:\dev\trellis

# Automated only (Trellis + git, synthetic S/M/L)
pwsh -File .\scripts\windows\Bench-All.ps1

# Full: also clone public anchors + guided GUI timing
pwsh -File .\scripts\windows\Bench-All.ps1 -PullAnchors -GuiCompetitors
```

First run builds a **release** `bench_suite` and generates fixtures (large ≈ 2 500 commits; usually under a minute). Later runs reuse `target\bench-repos\` unless you delete it.

### 4. What the GUI stopwatch asks you to do

With `-GuiCompetitors`, for each selected app and each fixture folder:

1. Path is printed and copied to the clipboard.  
2. Open that folder in the app.  
3. Press **Enter** to start the timer, perform the action, **Enter** to stop.  
4. **S** skips a cell; **Q** leaves that player.

Actions timed by default:

| Id | What to do in the GUI |
| --- | --- |
| `open_workspace` | Open / add the repo; wait until history + status look ready |
| `history_page` | Show the first history screen |
| `history_deep` | Scroll / load more history |
| `blame_file` | Blame a file under `src\…\file_XXXX.txt` |
| `view_diff` | Open diff for a dirty file |

Numbers are written to `target\bench-results\manual-windows.json`, then the suite re-prints a combined table (Trellis / git / your GUIs).

### 5. Re-run pieces later

```powershell
# Fixtures only
cargo run -p trellis-core --release --example bench_suite -- --prepare

# Automated compare only (fixtures already present)
cargo run -p trellis-core --release --example bench_suite -- --run --markdown --players=trellis,git

# Pull / refresh public anchors only
pwsh -File .\scripts\windows\Get-PublicAnchors.ps1

# GUI stopwatch only
pwsh -File .\scripts\windows\Measure-GuiCompetitors.ps1

# Merge GUI JSON into a fresh table
$env:TRELLIS_BENCH_MANUAL = "$PWD\target\bench-results\manual-windows.json"
cargo run -p trellis-core --release --example bench_suite -- --run --markdown --players=trellis,git,fork,gitkraken
```

### 6. Point Trellis / GUIs at the same folders

After prepare, open these paths in Trellis and in each competitor:

```text
C:\dev\trellis\target\bench-repos\small
C:\dev\trellis\target\bench-repos\medium
C:\dev\trellis\target\bench-repos\large
```

Optional anchors (with `-PullAnchors`):

```text
…\target\bench-repos\real-hello
…\target\bench-repos\real-express
…\target\bench-repos\real-typescript
```

Extra local clones:

```powershell
$env:TRELLIS_BENCH_REAL = "myrepo=D:\src\something;other=E:\more"
```

## Fixture sizes (synthetic)

| Name | Commits | Files | Dirty |
| --- | ---: | ---: | ---: |
| small | 50 | 24 | 6 |
| medium | 500 | 120 | 40 |
| large | 2 500 | 400 | 120 |

Same generator as Linux (`bench_suite --prepare`), so Win/Linux numbers are comparable for Trellis/git.

## Flags cheat sheet (`Bench-All.ps1`)

| Flag | Effect |
| --- | --- |
| `-PullAnchors` | `git clone` hello / express / TypeScript under `real-*` |
| `-GuiCompetitors` | Interactive stopwatch → JSON → combined table |
| `-GuiPlayers fork,gitkraken` | Which GUIs to prompt for |
| `-SkipAutomated` | Skip cargo bench (fixtures/GUI only; fixtures must exist) |
| `-SkipPrepare` | Do not regenerate fixtures |
| `-Players trellis,git` | Automated column set |

## Notes

- GUI timings are **wall-clock human stopwatch** (fair for trial apps with no API). Repeat a cell if you fumble the hotkeys.  
- Trellis/git columns are **median of 5** automated runs (release).  
- Antivirus first-scan can inflate the first GUI open; warm each app once before timing.  
- Corporate proxies: `-PullAnchors` needs GitHub HTTPS access; synthetic fixtures do not.
