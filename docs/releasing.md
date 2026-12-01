# Releasing desktop builds

How users install is in [install.md](install.md). **Public GitHub Release assets and the update feed are TBD** — Linux-first local installs (`npm run install:local`) are the supported path until then.

This page is for maintainers who cut signed releases when publishing resumes.

## Release candidate checklist

Run this before tagging a public or internal RC (e.g. `v0.30.3`):

### Automated

```bash
cargo test -p trellis-core
npx tsc --noEmit --project tsconfig.json
npm run build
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
```

Public GitHub assets / updater `latest.json` stay TBD until you intentionally publish them (below).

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
      "url": "https://github.com/cvrlab/trellis/releases/download/v0.17.0/Trellis_0.17.0_amd64.AppImage",
      "signature": "<contents of the .sig file>"
    },
    "darwin-aarch64": {
      "url": "https://github.com/cvrlab/trellis/releases/download/v0.17.0/Trellis.app.tar.gz",
      "signature": "<contents of the .sig file>"
    },
    "windows-x86_64": {
      "url": "https://github.com/cvrlab/trellis/releases/download/v0.17.0/Trellis_0.17.0_x64-setup.exe",
      "signature": "<contents of the .sig file>"
    }
  }
}
```

Upload the platform installers, their `.sig` files, and `latest.json` with the GitHub release for that version tag.
