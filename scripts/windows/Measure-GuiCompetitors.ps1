# Interactive stopwatch for trial GUIs (Fork, GitKraken, GitHub Desktop, Sublime Merge, …).
# Writes / merges TRELLIS_BENCH_MANUAL JSON for bench_suite --players=…
[CmdletBinding()]
param(
    [string]$OutFile = "",
    [string[]]$Players = @("fork", "gitkraken", "github-desktop", "sublime-merge"),
    [string[]]$Fixtures = @("small", "medium", "large"),
    [string[]]$Workflows = @("open_workspace", "history_page", "history_deep", "blame_file", "view_diff"),
    [string]$BenchRoot = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
if (-not $BenchRoot) {
    $BenchRoot = Join-Path $RepoRoot "target\bench-repos"
}
if (-not $OutFile) {
    $OutFile = Join-Path $RepoRoot "target\bench-results\manual-windows.json"
}
New-Item -ItemType Directory -Force -Path (Split-Path $OutFile) | Out-Null

$data = @{}
if (Test-Path $OutFile) {
    $data = Get-Content -Raw $OutFile | ConvertFrom-Json -AsHashtable
    if (-not $data) { $data = @{} }
}

function Read-KeyPrompt([string]$msg) {
    Write-Host $msg -ForegroundColor Cyan
    $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
}

Write-Host ""
Write-Host "GUI competitor stopwatch" -ForegroundColor Green
Write-Host "Fixtures are under: $BenchRoot"
Write-Host "For each cell: open the app on that folder, do the action, time with Enter/Enter."
Write-Host "Press S to skip a cell, Q to quit early. Results → $OutFile"
Write-Host ""

$workflowHelp = @{
    open_workspace = "Close the repo if open, then Open folder / Add repo and wait until history+status look ready."
    history_page   = "Show the commit history list (first screen / ~300 commits visible)."
    history_deep   = "Scroll / load more until a deep history page is populated."
    blame_file     = "Open blame on a tracked file under src\ (any file_XXXX.txt)."
    view_diff      = "Open the diff for a dirty/changed file in the working tree."
    auto_refresh   = "With the repo open idle, touch a file in Explorer and wait until the GUI notices (optional)."
}

foreach ($player in $Players) {
    Write-Host "==== player: $player ====" -ForegroundColor Yellow
    $ans = Read-Host "Include $player? [Y]es / [N]o / [Q]uit"
    if ($ans -match '^[Qq]') { break }
    if ($ans -match '^[Nn]') { continue }

    if (-not $data.ContainsKey($player)) { $data[$player] = @{} }

    foreach ($fixture in $Fixtures) {
        $repoPath = Join-Path $BenchRoot $fixture
        if (-not (Test-Path (Join-Path $repoPath ".git"))) {
            # also accept real-* names
            $alt = Join-Path $BenchRoot ("real-" + $fixture)
            if (Test-Path (Join-Path $alt ".git")) { $repoPath = $alt }
            else {
                Write-Host "  skip fixture $fixture (missing $repoPath)"
                continue
            }
        }
        Write-Host ""
        Write-Host ("  fixture {0} → {1}" -f $fixture, $repoPath) -ForegroundColor White
        Set-Clipboard -Value $repoPath -ErrorAction SilentlyContinue
        Write-Host "  (path copied to clipboard)"

        foreach ($wf in $Workflows) {
            $help = $workflowHelp[$wf]
            if (-not $help) { $help = $wf }
            Write-Host ("    [{0}] {1}" -f $wf, $help)
            Write-Host "    Enter=start timer, Enter=stop, S=skip, Q=quit player" -NoNewline
            $key = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
            Write-Host ""
            $ch = [string]$key.Character
            if ($ch -match '^[Qq]') { break }
            if ($ch -match '^[Ss]') {
                Write-Host "    skipped"
                continue
            }

            $sw = [System.Diagnostics.Stopwatch]::StartNew()
            Write-Host "    … timing (Enter to stop)" -ForegroundColor DarkYellow
            $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
            $sw.Stop()
            $ms = [math]::Round($sw.Elapsed.TotalMilliseconds, 1)
            Write-Host ("    recorded {0} ms" -f $ms) -ForegroundColor Green

            if (-not $data[$player].ContainsKey($wf)) { $data[$player][$wf] = @{} }
            $data[$player][$wf][$fixture] = $ms
        }
    }
}

# Convert nested hashtables to JSON
$json = $data | ConvertTo-Json -Depth 6
Set-Content -Path $OutFile -Value $json -Encoding UTF8
Write-Host ""
Write-Host "Wrote $OutFile" -ForegroundColor Green
Write-Host "Re-run automated compare with:"
Write-Host ('  $env:TRELLIS_BENCH_MANUAL="{0}"' -f $OutFile)
Write-Host "  cargo run -p trellis-core --release --example bench_suite -- --run --markdown --players=trellis,git,$($Players -join ',')"
