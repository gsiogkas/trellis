# Install Trellis

Packaged desktop builds ship for **Linux**, **macOS**, and **Windows**. You need **Git** on your `PATH` (2.29 or newer). **Git LFS** is optional; without it the LFS sidebar reports that LFS is missing.

Auto-update works only in these packaged apps (Settings → Check for updates). Building from source is covered in [development.md](development.md). Publishing signed installers is covered in [releasing.md](releasing.md).

## Where to download

Release binaries are published on GitHub:

**https://github.com/cvrlab/trellis/releases**

1. Open the latest release (or a specific version tag such as `v0.20.1`).
2. Under **Assets**, download the file for your OS and CPU (see below).
3. Do **not** download source archives (`.zip` / `.tar.gz` of the repo) unless you intend to [build from source](#from-source-all-platforms).

| Platform | Typical asset name | Notes |
| --- | --- | --- |
| Linux x86_64 | `Trellis_*_amd64.AppImage` | Make executable, then run |
| macOS Apple Silicon | `Trellis_*.dmg` or `Trellis.app.tar.gz` | Prefer `aarch64` / arm64 builds |
| macOS Intel | `Trellis_*.dmg` or `Trellis.app.tar.gz` | Prefer `x64` / x86_64 when listed |
| Windows x64 | `Trellis_*_x64-setup.exe` | NSIS installer; MSI may also appear |

Checksum or signature sidecars (`.sig`) are for the updater and release verification — end users normally only need the installer / AppImage / app bundle itself.

If the Releases page has no assets yet, builds are not published for that tag; use [from source](#from-source-all-platforms) or wait for a release that includes binaries.

## Build installers locally

```powershell
# Windows NSIS / MSI-style bundle (VS Build Tools + WebView2)
pwsh -File .\scripts\windows\Build-Msi.ps1
```

```bash
# macOS .app / .dmg
bash scripts/macos/build-dmg.sh
```

```bash
# Linux AppImage / deb (from a Linux host)
npm run tauri -- build
```

Artifacts land under `src-tauri/target/release/bundle/`.

## Linux

1. Download the AppImage from the [releases page](https://github.com/cvrlab/trellis/releases).
2. Make it executable and run it (from the directory where you saved the file):

```bash
chmod +x Trellis_*.AppImage
./Trellis_*.AppImage
```

No root install is required. On some distributions you may need FUSE / AppImage runtime support; if the AppImage fails to start, check your distro’s AppImage notes or extract it with `--appimage-extract` as a fallback.

WebKitGTK is bundled for the AppImage path; you do not need a separate desktop WebKit package to *run* the AppImage (you do need it to *build* from source — see [development.md](development.md)).

## macOS

1. Download the macOS build for your chip from the [releases page](https://github.com/cvrlab/trellis/releases) (`aarch64` for Apple Silicon, `x86_64` for Intel when provided).
2. Open the disk image if present, then drag **Trellis** into Applications (or unpack the `.tar.gz` and move the `.app`).
3. On first launch, if Gatekeeper blocks an unsigned or ad-hoc signed build: right-click the app → **Open**, or allow it under **System Settings → Privacy & Security**.

Trellis does not require admin rights for a normal Applications install by the current user.

## Windows

1. Download the NSIS installer (`*-setup.exe`) from the [releases page](https://github.com/cvrlab/trellis/releases).
2. Run it. By default Trellis installs for the **current user** under `%LOCALAPPDATA%` — **no Administrator / UAC prompt**.
3. Start Trellis from the Start menu shortcut.

A system-wide (`perMachine`) install would need admin rights; Trellis does not use that mode unless the release config is changed.

## After install

- Open a repository folder (Browse in the desktop app, or paste a path).
- If the folder is not a Git repo, Trellis offers to initialize it.
- Optional: install [Git LFS](https://git-lfs.com/) for the LFS sidebar (track / lock / pull / push).

## Arch / local Linux package

If you develop on Arch (or CachyOS / EndeavourOS / Manjaro), you can install a normal desktop app and refresh it whenever the tree changes — no need to leave `tauri dev` running.

**User install** (recommended for day-to-day; no root):

```bash
git clone https://github.com/cvrlab/trellis.git
cd trellis
npm install
npm run install:local
```

That builds a release binary and installs into `~/.local` (`bin/trellis`, a `.desktop` entry, and an icon). Ensure `~/.local/bin` is on your `PATH`, then start **Trellis** from the app menu (search “Trellis”) or run `trellis`.

After you pull or edit code, update the installed app with the same command:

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

## From source (all platforms)

Clone the repository anywhere, then build from that directory:

```bash
git clone https://github.com/cvrlab/trellis.git
cd trellis
npm install
npm run tauri build
```

Artifacts land under `src-tauri/target/release/bundle/` (AppImage, macOS bundle, NSIS/MSI). Dev loop: `npm run tauri dev`. See [development.md](development.md) for OS build dependencies.

On Linux only, prefer `npm run install:local` (above) when you want an installed app instead of an AppImage.
