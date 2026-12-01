# Trellis

A dense, graph-first Git client in the spirit of Fork. **Linux is the primary platform** — day-to-day development, packaging, and installs are aimed at Arch / CachyOS and other modern Linux desktops.

macOS and Windows builds are supported in the Tauri toolchain (howto below). **Public release binaries are TBD** — until then, run from source or install locally on Linux.

**Current version:** see [CHANGELOG.md](CHANGELOG.md) / `package.json`. Feature list and roadmap: [docs/roadmap.md](docs/roadmap.md).

## Install on Linux (recommended)

You need **Git** on your `PATH` (2.29+). **Git LFS** is optional.

### Arch / CachyOS — local install you can refresh

```bash
git clone https://github.com/cvrlab/trellis.git
cd trellis
npm install
npm run install:local    # → ~/.local; re-run after code changes
# or: npm run install:arch   # pacman package into /usr
```

Then launch `trellis` or use the desktop entry. No need to leave `tauri dev` open for daily use. Details: [docs/install.md](docs/install.md#arch--local-linux-package).

### AppImage (portable)

```bash
npm install
npm run package:appimage
```

Writes `artifacts/Trellis_*.AppImage` (and the Tauri bundle path). Needs WebKitGTK 4.1 plus AppImage tooling (`patchelf`; Tauri pulls `appimagetool` / linuxdeploy as needed). On Arch / CachyOS: `webkit2gtk-4.1 librsvg patchelf` and a normal build toolchain.

### Flatpak (user install)

```bash
npm install
npm run package:flatpak          # build + flatpak-builder --user --install
npm run package:flatpak -- --bundle   # also export artifacts/*.flatpak
```

Requires `flatpak`, `flatpak-builder`, and Flathub `org.gnome.Platform//47` + Sdk. Host **Git** (and optional `gh` / `git-lfs`) run via shims (`flatpak-spawn --host`). Home directory is visible to open repos. Launch: `flatpak run dev.cvrlab.trellis`.

Public GitHub Release assets remain **TBD**.

## Run from source (Linux)

Requirements: Node.js 22+, Rust stable, Git on `PATH`, and WebKitGTK 4.1 for desktop builds.

```bash
npm install
npm run tauri dev
```

Browser UI + local API (two terminals):

```bash
npm install
npm run server
npm run dev
```

Open `http://127.0.0.1:1420`, paste a repository folder, and choose **Open**. The API listens on `127.0.0.1:4737`.

## Windows and macOS (howto)

Trellis is a Tauri 2 app, so the same tree builds on Win/Mac when the host toolchain is present. **Signed public installers are TBD.**

| Host | Build | Notes |
| --- | --- | --- |
| Windows | `pwsh -File .\scripts\windows\Build-Msi.ps1` or `npm run tauri build` | VS Build Tools + WebView2 |
| macOS | `bash scripts/macos/build-dmg.sh` or `npm run tauri build` | Xcode / Apple toolchain; Apple Silicon vs Intel targets as usual |

Dev loop on either OS: `npm install && npm run tauri dev`. Full dependency notes: [docs/development.md](docs/development.md). Installer / AppImage / `.app` layout: [docs/install.md](docs/install.md#windows--macos-howto).

Cross-building from Linux to Win/Mac is not the supported path — build on the target OS (or a matching VM/CI runner).

## Docs

| Doc | What |
| --- | --- |
| [docs/usage.md](docs/usage.md) | Day-to-day UI |
| [docs/roadmap.md](docs/roadmap.md) | Shipped features + roadmap |
| [docs/architecture.md](docs/architecture.md) | Layout of the crates / UI |
| [docs/ai.md](docs/ai.md) | Offline assist + optional model |
| [docs/development.md](docs/development.md) | Build dependencies |
| [docs/install.md](docs/install.md) | Linux install + Win/Mac howto |
| [docs/releasing.md](docs/releasing.md) | Maintainer release/signing (**public feed TBD**) |
| [docs/large-repos.md](docs/large-repos.md) | Large-repo tips |

## Versioning

Semantic versions, annotated tags (`v0.30.0`). See [CHANGELOG.md](CHANGELOG.md).

## License

MIT. See [LICENSE](LICENSE).
