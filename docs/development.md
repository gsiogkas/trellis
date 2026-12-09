# Development

End-user install notes for packaged builds are in [install.md](install.md). This page is for building and hacking on Trellis.

## Requirements

- Rust stable (edition 2024) and Cargo
- Node.js 22+
- Git 2.29 or newer (`--end-of-options`)
- Linux desktop builds also need WebKitGTK 4.1

## Browser workflow

Two processes:

```bash
npm install
npm run server    # API on http://127.0.0.1:4737
npm run dev       # UI on http://127.0.0.1:1420
```

Vite proxies `/api` to the Rust server. Open a repository by pasting its folder path. Recent repositories are stored in the Trellis config directory (`$XDG_CONFIG_HOME/trellis` or `~/.config/trellis`).

The API can run shell commands (`runShell`), so it only answers requests addressed to `127.0.0.1` / `localhost` / `[::1]` on its own port, and refuses any `Origin` that is not loopback. Other websites open in the same browser get `403`. There is no CORS layer; keep using the Vite proxy rather than calling the port from another origin.

Override the API port with `TRELLIS_PORT`. Override the config directory with `TRELLIS_CONFIG_DIR`.

## Desktop workflow

```bash
npm install
npm run tauri dev
```

The window talks to Rust directly. It does not need `npm run server`.

### Install a local desktop app (Linux / Arch)

To run Trellis from the app menu or `trellis` on your `PATH` without `tauri dev` each time:

```bash
npm run install:local
```

That builds a release binary (`tauri build --no-bundle`) and installs it under `~/.local` (binary, `.desktop` file, icon). Re-run the same command after you change code.

For a system package on Arch and derivatives (CachyOS, etc.):

```bash
npm run install:arch
```

That runs `makepkg -si` via `packaging/arch/PKGBUILD` and installs into `/usr`. See [install.md](install.md#arch--local-linux-package).

### AppImage / Flatpak packages (Linux)

```bash
npm run package:appimage   # artifacts/Trellis_*.AppImage
npm run package:flatpak    # user Flatpak install (host git via shims)
```

`install:local` stays `--no-bundle` for fast refresh. Packaging details: [install.md](install.md).

### App icon

Canonical mark: [`public/logo.svg`](../public/logo.svg) (lattice + branch). Regenerate PNG/ICO/ICNS bundles with:

```bash
npm run icons:refresh
npm run install:local   # so the desktop entry / hicolor icons update
```

## Tests

```bash
cargo test -p trellis-core
npx tsc --noEmit --project tsconfig.json
npm run build
```

Core tests create temporary repositories and do not touch your global Git config. They set `user.name` only inside those temp repos.

For a full release-candidate pass (packages + manual UI smoke), see [releasing.md](releasing.md#release-candidate-checklist).

## Large-repo / workflow bench

```bash
npm run bench:workflows
cargo run -p trellis-core --release --example bench_repo -- /devel/dev/oss/depthai
```

See [benchmarks.md](benchmarks.md) for small/medium/large fixtures and Trellis-vs-git workflows, [benchmarks-windows.md](benchmarks-windows.md) for the Windows turn-key + GUI trials pack, and [large-repos.md](large-repos.md) for the DepthAI demo walkthrough.

## Layout

```
src/                 SolidJS interface
src-tauri/           Tauri shell
crates/trellis-core/ Git engine and rpc
crates/trellis-server/ Local HTTP API
docs/                Usage and architecture
```

## Versioning

`Cargo.toml` (`workspace.package.version`), `package.json`, and `src-tauri/tauri.conf.json` stay on the same version. Annotated tags use a `v` prefix (`v0.31.0-alpha.4`). Pushing a version tag runs CI portable Linux/Windows/macOS release uploads ([releasing.md](releasing.md#github-actions-portable-releases)). Shell UX guidelines live in [design.md](design.md) (chrome unlocked). Features vs roadmap live in [roadmap.md](roadmap.md). Record user-visible changes in `CHANGELOG.md`. Updater signing is optional and documented in [releasing.md](releasing.md).
