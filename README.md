# Trellis

<p align="center">
  <img src="branding/logo.svg" alt="Trellis" width="96" height="96">
</p>

A dense, graph-first Git client with a **modern desktop look**, shaped by best practices from **Fork**, **GitKraken**, **Tower**, and **Tauri** (dense ribbon that still breathes on Full HD, working-copy/history modes, timeline-first history, and a lightweight native shell). **Linux is the primary platform** — day-to-day development, packaging, and installs are aimed at Arch / CachyOS and other modern Linux desktops.

<p align="center">
  <img src="branding/screenshot.png" alt="Trellis History Timeline" width="100%">
</p>

**Why “Trellis”?** A garden trellis is a lattice that guides growth without hiding it. The same idea fits a Git UI: a clear frame for branches, history, and working-copy changes so the graph stays readable while you climb through it.

macOS and Windows builds are supported in the Tauri toolchain (howto below). **Version tags** (`v*`) publish portable **Linux AppImage**, **Windows** NSIS + zip, and **macOS** `.dmg` / `.app` (Apple Silicon + Intel) via GitHub Actions — see [Releases](https://github.com/gsiogkas/trellis/releases).

**Linux-centric development.** Day-to-day work, packaging, and the best-tested path are on Linux. Windows and macOS CI artifacts are welcome for testers, but expect sharper edges there — especially **macOS**, where CI builds are **unsigned / not notarized** and Gatekeeper may say the app is “damaged” (clear quarantine with `xattr -cr`; details in [docs/install.md](docs/install.md#macos-gatekeeper-unsigned-downloads)).

**Help wanted.** Try a [release](https://github.com/gsiogkas/trellis/releases) on Linux (preferred) or Windows/macOS, [open an issue](https://github.com/gsiogkas/trellis/issues) with what you hit, or send a PR. See [docs/development.md](docs/development.md).

**Current version:** see [CHANGELOG.md](CHANGELOG.md) / `package.json`. Feature list and roadmap: [docs/roadmap.md](docs/roadmap.md).

## Install on Linux (recommended)

You need **Git** on your `PATH` (2.29+). **Git LFS** is optional.

### Arch / CachyOS — local install you can refresh

```bash
git clone https://github.com/gsiogkas/trellis.git
cd trellis
npm install
npm run install:local    # → ~/.local; re-run after code changes
# or: npm run install:arch   # pacman package into /usr
```

Then launch `trellis` or use the desktop entry. From a folder:

```bash
trellis .                 # open this directory if it is a Git repo
trellis /path/to/project  # same for any path
```

If the folder is not a Git repository, Trellis asks whether to **Initialize** (`git init` with `main`) or **Quit**. Details: [docs/install.md](docs/install.md#arch--local-linux-package).

### AppImage / deb (portable)

```bash
npm install
npm run package:appimage
./artifacts/Trellis_*.AppImage
./artifacts/Trellis_*.AppImage .    # open cwd if it is a Git repo
```

Artifacts land in `artifacts/` (`Trellis_<ver>_amd64.AppImage`, and `.deb` when available). Full howto: [docs/install.md](docs/install.md#appimage-portable-local).

### Flatpak (user install)

```bash
npm install
npm run package:flatpak                 # --user --install
npm run package:flatpak -- --bundle     # also artifacts/*.flatpak
flatpak run dev.gsiogkas.trellis
flatpak run dev.gsiogkas.trellis .
```

Needs Flathub `org.gnome.Platform//47` + Sdk and `flatpak-builder` (or `org.flatpak.Builder`). Host Git via shims. Howto: [docs/install.md](docs/install.md#flatpak-user-install-local).

Flathub publication remains **TBD**. Tagged GitHub Releases attach AppImage / Windows / macOS portables via CI ([docs/releasing.md](docs/releasing.md#github-actions-portable-releases)).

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

Trellis is a Tauri 2 app, so the same tree builds on Win/Mac when the host toolchain is present. Windows and macOS installers also ship from CI on version tags (macOS builds are unsigned).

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
| [docs/status-review.md](docs/status-review.md) | Honest maturity review vs other Git GUIs |
| [docs/architecture.md](docs/architecture.md) | Layout of the crates / UI |
| [docs/ai.md](docs/ai.md) | Offline assist + optional model |
| [docs/development.md](docs/development.md) | Build dependencies |
| [docs/install.md](docs/install.md) | Linux install + Win/Mac howto |
| [docs/releasing.md](docs/releasing.md) | Version tags, CI portables, updater signing |
| [docs/large-repos.md](docs/large-repos.md) | Large-repo tips |
| [docs/security.md](docs/security.md) | Security model: untrusted repos, CSP, secrets |
| [docs/stability.md](docs/stability.md) | Versioning, release cadence, settings across upgrades |

## Versioning

Semantic versions, annotated tags (`v0.31.0-alpha.6`, `v0.31.0`, …). See [CHANGELOG.md](CHANGELOG.md).

## License

MIT. See [LICENSE](LICENSE).
