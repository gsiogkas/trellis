# Install Trellis

**Linux is the primary platform.** The usual path is a local Arch/CachyOS install from this tree (or `tauri build` on any Linux desktop).

**Public GitHub Release assets (AppImage / `.dmg` / NSIS) are TBD.** Until they appear, do not expect downloadable installers on the Releases page — build or install from source instead.

You need **Git** on your `PATH` (2.29 or newer). **Git LFS** is optional; without it the LFS sidebar reports that LFS is missing.

Auto-update is wired for packaged apps ([releasing.md](releasing.md)); the public update feed is also **TBD**.

## Linux

### Arch / local Linux package

If you develop on Arch (or CachyOS / EndeavourOS / Manjaro), install a normal desktop app and refresh it whenever the tree changes — no need to leave `tauri dev` running.

**User install** (recommended for day-to-day; no root):

```bash
git clone https://github.com/cvrlab/trellis.git
cd trellis
npm install
npm run install:local
```

That builds a release binary and installs into `~/.local` (`bin/trellis`, a `.desktop` entry, and an icon). Ensure `~/.local/bin` is on your `PATH`, then start **Trellis** from the app menu or run `trellis`.

After you pull or edit code:

```bash
npm run install:local
```

Use `npm run install:local -- --skip-build` to re-copy the last release binary without compiling.

If the menu entry does not appear immediately, run `update-desktop-database ~/.local/share/applications` or log out and back in once.

**System package** (pacman, installs under `/usr`):

```bash
# needs base-devel, webkit2gtk-4.1, node, rust
npm run install:arch
```

This runs `makepkg -si` with `packaging/arch/PKGBUILD`. Re-run after changes to rebuild and reinstall.

Runtime dependency: `webkit2gtk-4.1` (and the usual GTK stack). Build deps are listed in the PKGBUILD.

### Linux AppImage / deb (local)

```bash
npm install
npm run tauri -- build
```

Artifacts land under `src-tauri/target/release/bundle/`. For an AppImage:

```bash
chmod +x src-tauri/target/release/bundle/appimage/Trellis_*.AppImage
./src-tauri/target/release/bundle/appimage/Trellis_*.AppImage
```

WebKitGTK is needed to *build*; a bundled AppImage typically does not need a separate desktop WebKit package to *run*. See [development.md](development.md) for distro packages.

## Windows / macOS howto

Trellis builds with Tauri 2 on Windows and macOS. Use a native host (or VM) with the usual desktop toolchain. **Published installers are TBD** — these steps produce local artifacts only.

### Windows

1. Install [VS Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (C++ workload), [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/), Node.js 22+, Rust stable, and Git.
2. Clone the repo, then either:

```powershell
npm install
npm run tauri build
```

or the helper script:

```powershell
pwsh -File .\scripts\windows\Build-Msi.ps1
```

3. Run the NSIS / MSI-style bundle from `src-tauri\target\release\bundle\`. Default layout installs for the **current user** (no admin) when using the standard NSIS config.

Dev loop: `npm run tauri dev`.

### macOS

1. Install Xcode (or CLT), Node.js 22+, Rust stable, and Git.
2. Clone the repo, then either:

```bash
npm install
npm run tauri build
```

or:

```bash
bash scripts/macos/build-dmg.sh
```

3. Open the `.dmg` / `.app` under `src-tauri/target/release/bundle/`. Gatekeeper may require right-click → **Open** for unsigned or ad-hoc signed local builds.

Dev loop: `npm run tauri dev`. Prefer building on the same CPU (Apple Silicon vs Intel) you intend to run.

### Cross-building

Building Windows or macOS artifacts from a Linux host is **not** the supported workflow. Use a Windows or macOS machine / CI runner.

## From source (all platforms)

```bash
git clone https://github.com/cvrlab/trellis.git
cd trellis
npm install
npm run tauri build
```

Artifacts: `src-tauri/target/release/bundle/`. Dev: `npm run tauri dev`. OS build dependencies: [development.md](development.md).

On Linux, prefer `npm run install:local` when you want an installed app instead of an AppImage.

## After install

- Open a repository folder (Browse in the desktop app, or paste a path).
- If the folder is not a Git repo, Trellis offers to initialize it.
- Optional: install [Git LFS](https://git-lfs.com/) for the LFS sidebar (track / lock / pull / push).

## Releases TBD

When public release assets ship, this page will list the download table (AppImage / `.dmg` / NSIS) and checksum notes. Until then, treat GitHub Releases as tags + source only unless assets clearly appear for a given version.
