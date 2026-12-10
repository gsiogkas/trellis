# Releasing desktop builds

How users install is in [install.md](install.md). What version numbers mean, release cadence, the changelog format and the settings-migration rules are in [stability.md](stability.md).

**Alpha and later version tags** (`v0.31.0-alpha.6`, `v0.31.0`, …) trigger GitHub Actions to attach portable **Linux**, **Windows**, and **macOS** builds to the GitHub Release for that tag. Signed auto-update `latest.json` publishing is still optional (needs the updater private key in repo secrets).

Development is **Linux-centric**: `npm run install:local` and AppImage are the day-to-day path. Release notes should remind testers that Windows/macOS are secondary, macOS CI builds are unsigned (Gatekeeper “damaged” → `xattr -cr`), and that issues / PRs are welcome.

## GitHub Actions portable releases

Workflow: [`.github/workflows/release.yml`](../.github/workflows/release.yml).

### Cut an alpha (or stable) release

1. Align versions in `Cargo.toml` (`workspace.package.version`), `package.json`, `src-tauri/tauri.conf.json`, and `CHANGELOG.md`.
2. If a row in [status-review.md](status-review.md) changed (a feature landed, a platform matured, a gap closed), update [`scripts/comparison-data.mjs`](../scripts/comparison-data.mjs) and run `npm run docs:comparison` to regenerate `docs/images/comparison.png`. Only bump `asOf` in that file when you've actually rechecked the other tools, not on every render.
3. Run the automated checks below.
4. Commit, then create an annotated tag whose name matches the version with a `v` prefix:

```bash
git tag -a v0.31.0-alpha.6 -m "v0.31.0-alpha.6"
git push origin main
git push origin v0.31.0-alpha.6
```

   **The tag push is the step that actually ships the release — don't stop after `git tag`.** Confirm it reached GitHub before moving on:

   ```bash
   git ls-remote --tags origin | grep v0.31.0-alpha.6   # tag is on origin
   gh run list --workflow=release.yml --limit 1          # Release workflow picked it up
   gh release view v0.31.0-alpha.6                        # release exists once the build finishes
   ```

5. The **Release** workflow builds on `ubuntu-22.04`, `windows-latest`, and `macos-latest` (Apple Silicon + Intel targets), creates/updates the GitHub Release for that tag (prerelease when the version contains `alpha` / `beta` / `rc`), and uploads:
   - Linux: AppImage (+ `.deb` when produced) — preferred test target
   - Windows: NSIS setup + `Trellis_<ver>_x64_portable.zip` (`trellis.exe`)
   - macOS: `.dmg` / `.app` for `aarch64-apple-darwin` and `x86_64-apple-darwin` (unsigned / not notarized; “damaged” → `xattr -cr`, see [install.md](install.md#macos-gatekeeper-unsigned-downloads))

CI disables updater signatures via [`.github/tauri-ci.json`](../.github/tauri-ci.json) so releases work without `TAURI_SIGNING_PRIVATE_KEY`. When you are ready for the in-app updater feed, add the signing secrets and drop the `--config .github/tauri-ci.json` override (see Signing keys below).

Repo Settings → Actions → General → Workflow permissions must allow **Read and write** so the job can create the release.

### Manual dispatch

**Actions → Release → Run workflow** builds from the selected ref and tags/releases as `v` + `package.json` version (useful if a tag push was missed). Tag pushes and manual runs both build Linux + Windows + macOS; there is no automatic “skip unchanged platforms” (release assets must match that version).

## Release candidate checklist

Run this before tagging a public or internal RC / alpha (e.g. `v0.31.0-alpha.6`):

### Automated

```bash
npm test
npx tsc --noEmit --project tsconfig.json
npm run build
npm run test:e2e
```

Optional benches: `npm run bench:workflows` (see [benchmarks.md](benchmarks.md)).

### Linux packages

```bash
npm run package:appimage          # → artifacts/Trellis_*_amd64.AppImage (+ .deb when available)
npm run install:local             # refresh ~/.local desktop install
# if Flathub + flatpak-builder are available:
npm run package:flatpak
npm run package:flatpak -- --bundle
```

Smoke the AppImage: `./artifacts/Trellis_*.AppImage` and `./artifacts/Trellis_*.AppImage .` in a Git repo and in a plain folder (Initialize / Quit).

### Manual UI smoke

1. Open a dirty repo: stage / unstage / commit, line stage in Diff.
2. Narrow the window to minimum width: ribbon must not overlap — expect compact icons or **Sync / Branch / Tools** menus.
3. History / Timeline: select commit, cherry-pick or drag-merge once; Undo works.
4. `trellis /path/to/non-git` → Initialize or Quit; Quit exits.
5. Settings → toolbar size large/comfortable/compact still respects preference when the window is wide.

### Tag

```bash
# versions aligned: Cargo.toml, package.json, src-tauri/tauri.conf.json, CHANGELOG.md
git tag -a vX.Y.Z -m "vX.Y.Z"
git push origin vX.Y.Z   # triggers portable Linux + Windows + macOS release assets
```

Updater `latest.json` on the release feed stays opt-in until signing secrets are configured (below).

### Verified RCs

| Version | Date | Automated | AppImage | install:local | Flatpak | Notes |
|---------|------|-----------|----------|---------------|---------|-------|
| 0.30.3 | 2026-12-01 | `cargo test -p trellis-core` (53 ok), `tsc --noEmit`, `npm run build` | `artifacts/Trellis_0.30.3_amd64.AppImage` via appimagetool fallback (Tauri bundler EACCES in sandbox) | `~/.local/bin/trellis` 0.30.3 | skipped — no `flatpak-builder`; Flathub is system-only here | AppImage + local binary stayed up 8s under `DISPLAY=:0` for a Git path and a plain folder (timeout smoke). Manual ribbon/Timeline/Settings UI still for a human pass. |

---

Trellis uses the Tauri updater plugin. Signed installers publish a static `latest.json` feed that the desktop app checks from **Settings → Check for updates** or the command palette.

## Signing keys

The public key lives in `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`) and is also mirrored in `src-tauri/updater.key.pub`.

The matching private key must stay secret. Keep it outside the repository (or as a CI secret). Locally:

```bash
export TAURI_SIGNING_PRIVATE_KEY="/path/to/updater.key"
# optional if the key has a password:
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""
```

To rotate keys for a fork, generate a new pair and replace the pubkey in `tauri.conf.json`:

```bash
npm run tauri signer generate -- -w ./src-tauri/updater.key
```

## Build artifacts

```bash
npm run tauri build
```

With `bundle.createUpdaterArtifacts` enabled, Tauri writes the installers plus `.sig` signature files next to them.

## Update feed

Host `latest.json` at the endpoint configured under `plugins.updater.endpoints` (default: GitHub Releases `…/latest/download/latest.json`). Example shape:

```json
{
  "version": "0.17.0",
  "notes": "What changed",
  "pub_date": "2026-11-26T12:00:00Z",
  "platforms": {
    "linux-x86_64": {
      "url": "https://github.com/gsiogkas/trellis/releases/download/v0.17.0/Trellis_0.17.0_amd64.AppImage",
      "signature": "<contents of the .sig file>"
    },
    "darwin-aarch64": {
      "url": "https://github.com/gsiogkas/trellis/releases/download/v0.17.0/Trellis.app.tar.gz",
      "signature": "<contents of the .sig file>"
    },
    "windows-x86_64": {
      "url": "https://github.com/gsiogkas/trellis/releases/download/v0.17.0/Trellis_0.17.0_x64-setup.exe",
      "signature": "<contents of the .sig file>"
    }
  }
}
```

Upload the platform installers, their `.sig` files, and `latest.json` with the GitHub release for that version tag.
