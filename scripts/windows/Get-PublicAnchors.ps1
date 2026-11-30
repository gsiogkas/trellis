# Clone curated public GitHub repos used as real-world bench anchors.
# Requires: git + network. Repos land under target/bench-repos/real-<name>/
[CmdletBinding()]
param(
    [string]$Root = "",
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
if (-not $Root) {
    $Root = Join-Path $RepoRoot "target\bench-repos"
}
New-Item -ItemType Directory -Force -Path $Root | Out-Null

# Curated by approximate history size (full clones; first run can take a while).
$Anchors = @(
    @{ Name = "hello";   Url = "https://github.com/octocat/Hello-World.git";   Hint = "tiny (~1 commit)" },
    @{ Name = "express"; Url = "https://github.com/expressjs/express.git";     Hint = "medium (~thousands of commits)" },
    @{ Name = "typescript"; Url = "https://github.com/microsoft/TypeScript.git"; Hint = "large (many thousands of commits)" }
)

function Ensure-Git {
    if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
        throw "git not found. Install Git for Windows: https://git-scm.com/download/win"
    }
}

Ensure-Git
Write-Host "Anchors → $Root"

foreach ($a in $Anchors) {
    $dest = Join-Path $Root ("real-" + $a.Name)
    if ((Test-Path (Join-Path $dest ".git")) -and -not $Force) {
        Write-Host ("  {0} ok (cached)  [{1}]" -f $a.Name, $a.Hint)
        continue
    }
    if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
    Write-Host ("  cloning {0} … {1}" -f $a.Name, $a.Hint)
    git clone --quiet $a.Url $dest
    if ($LASTEXITCODE -ne 0) { throw "git clone failed: $($a.Url)" }
    Write-Host ("  {0} ready" -f $a.Name)
}

Write-Host ""
Write-Host "bench_suite auto-picks real-* folders under the fixture root."
Write-Host "Or set TRELLIS_BENCH_REAL=label=C:\path;other=D:\path"
