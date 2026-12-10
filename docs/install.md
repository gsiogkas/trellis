# Install Trellis

**Linux is the primary platform.** The usual path is a local Arch/CachyOS install from this tree (or `tauri build` on any Linux desktop).

**GitHub Release assets** for version tags (`v*`): portable **Linux AppImage** (+ `.deb` when available), **Windows** NSIS + portable zip, and **macOS** `.dmg` / `.app` (Apple Silicon + Intel) are built by CI ([releasing.md](releasing.md#github-actions-portable-releases)). Developers can still install from source (`npm run install:local` on Linux).

You need **Git** on your `PATH` (2.29 or newer). **Git LFS** is optional; without it the LFS sidebar reports that LFS is missing.

Auto-update is wired for packaged apps ([releasing.md](releasing.md)); publishing a signed `latest.json` feed remains optional until updater signing secrets are set in CI.

## Linux

### Arch / local Linux package

If you develop on Arch (or CachyOS / EndeavourOS / Manjaro), install a normal desktop app and refresh it whenever the tree changes — no need to leave `tauri dev` running.

**User install** (recommended for day-to-day; no root):

```bash
git clone https://github.com/gsiogkas/trellis.git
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

### AppImage (portable, local)

```bash
npm install
npm run package:appimage
```

Writes `artifacts/Trellis_<version>_amd64.AppImage` (and a `.deb` when the Tauri deb bundler succeeds). The script prefers Tauri’s AppImage bundler and falls back to `appimagetool` if needed (`APPIMAGE_EXTRACT_AND_RUN=1`, no FUSE required).

Build deps: WebKitGTK 4.1, `librsvg`, `patchelf`, curl (for the fallback tool). Arch / CachyOS: `webkit2gtk-4.1 librsvg patchelf` with `base-devel`, Node, and Rust.

```bash
chmod +x artifacts/Trellis_*.AppImage
./artifacts/Trellis_*.AppImage
# or open a repo directly:
./artifacts/Trellis_*.AppImage /path/to/repo
```

A bundled AppImage usually does not need a separate desktop WebKit package to *run*. Tagged releases also publish AppImages via CI ([releasing.md](releasing.md#github-actions-portable-releases)).

### Flatpak (user install, local)

```bash
npm install
# once: flathub + Platform/Sdk (+ optional Builder)
flatpak remote-add --if-not-exists --user flathub https://dl.flathub.org/repo/flathub.flatpakrepo
flatpak install -y --user flathub org.gnome.Platform//47 org.gnome.Sdk//47
# Arch: pacman -S flatpak-builder   OR   flatpak install --user flathub org.flatpak.Builder
npm run package:flatpak
# optional single-file bundle:
npm run package:flatpak -- --bundle   # → artifacts/Trellis-<version>-x86_64.flatpak
```

Uses [`packaging/flatpak/dev.gsiogkas.trellis.yml`](../packaging/flatpak/dev.gsiogkas.trellis.yml): installs a prebuilt Trellis binary into a user Flatpak with GNOME Platform 47. Finish-args grant home filesystem + network; `/app/bin/git` (and `gh` / `git-lfs`) shim to the **host** via `flatpak-spawn --host`.

```bash
flatpak run dev.gsiogkas.trellis
flatpak run dev.gsiogkas.trellis .
```

The in-app login prompt for HTTPS / SSH remotes does not work in the Flatpak build yet: host Git cannot run the sandboxed askpass helper. Configure a Git credential helper or load your key into `ssh-agent` on the host.

Flathub publication is out of scope for now (releases TBD).

## Windows / macOS howto

Trellis builds with Tauri 2 on Windows and macOS. Use a native host (or VM) with the usual desktop toolchain. CI publishes Windows NSIS + portable zip and macOS `.dmg` / `.app` on version tags; these steps still produce local artifacts when you need them.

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

3. Open the `.dmg` / `.app` under `src-tauri/target/release/bundle/`. Local unsigned builds can hit the same Gatekeeper “damaged” dialog as CI downloads — see [macOS Gatekeeper](#macos-gatekeeper-unsigned-downloads).

Dev loop: `npm run tauri dev`. Prefer building on the same CPU (Apple Silicon vs Intel) you intend to run.

### Cross-building

Building Windows or macOS artifacts from a Linux host is **not** the supported workflow. Use a Windows or macOS machine / CI runner.

## From source (all platforms)

```bash
git clone https://github.com/gsiogkas/trellis.git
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

## GitHub Releases

Pushing an annotated version tag (`v0.31.0-alpha.6`, …) runs the Release workflow and attaches:

| Asset | Platform | Notes |
| --- | --- | --- |
| `Trellis_*.AppImage` | Linux x86_64 | Preferred / best-tested portable; needs Git on `PATH` |
| `Trellis_*.deb` | Linux x86_64 | When the bundler produces one |
| `Trellis_*-setup.exe` | Windows x64 | NSIS (current-user style); community-tested |
| `Trellis_*_x64_portable.zip` | Windows x64 | Unzip and run `trellis.exe` (WebView2 required) |
| `Trellis_*.dmg` / `.app` | macOS aarch64 + x86_64 | Unsigned CI builds — see [macOS Gatekeeper](#macos-gatekeeper-unsigned-downloads) |

**Disclaimer:** Trellis is developed **Linux-first**. Linux AppImage / local install get the most day-to-day exercise. Windows and macOS binaries from CI are for early testers; report breakage. macOS downloads are not Apple-signed — Gatekeeper “damaged” is expected until Developer ID + notarization exist.

**Try it / contribute:** download a [release](https://github.com/gsiogkas/trellis/releases), prefer Linux if you can, file issues or PRs on GitHub. Alpha / beta / rc tags are marked as GitHub prereleases. Details: [releasing.md](releasing.md#github-actions-portable-releases).

### macOS Gatekeeper (unsigned downloads)

CI macOS builds are **not** Apple-signed or notarized. After a browser download (Safari especially), macOS often shows **“Trellis” is damaged and can’t be opened** instead of the older “unidentified developer” dialog. That is quarantine + unsigned binary, not a corrupt file. Prefer `Trellis_*_aarch64.dmg` on Apple Silicon and `Trellis_*_x64.dmg` on Intel.

Clear quarantine, then open:

```bash
# after mounting the .dmg and copying Trellis.app somewhere (e.g. ~/Applications)
xattr -cr /path/to/Trellis.app
open /path/to/Trellis.app
```

If you still have the `.dmg` only:

```bash
xattr -cr ~/Downloads/Trellis_*.dmg
```

Right-click → **Open** sometimes works for “unidentified developer”; it often does **not** clear the “damaged” path — use `xattr -cr` instead. Proper Developer ID signing + notarization is the long-term fix.
