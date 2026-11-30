# Trellis

A fast, cross-platform Git client for macOS, Windows, and Linux. Graph-first and dense, in the spirit of Fork, without locking you to one operating system.

**Version 0.19.0** is a working client for everyday Git. See [docs/roadmap.md](docs/roadmap.md) for the full feature list and what is still ahead.

## Install

Download packaged builds from **https://github.com/cvrlab/trellis/releases** (Assets for your OS). Details: [docs/install.md](docs/install.md).

- [Linux (AppImage)](docs/install.md#linux)
- [macOS](docs/install.md#macos)
- [Windows](docs/install.md#windows)
- [Arch / local Linux package](docs/install.md#arch--local-linux-package) — install once, re-run after changes

You need Git on your `PATH`; Git LFS is optional.

### Arch / CachyOS (local install you can refresh)

```bash
git clone https://github.com/cvrlab/trellis.git
cd trellis
npm install
npm run install:local    # → ~/.local; re-run after code changes
# or: npm run install:arch   # pacman package into /usr
```

Then launch `trellis` or use the desktop entry. No need to keep `tauri dev` open for daily use.

## Run from source

Requirements: Node.js 22+, Rust stable, and Git on your `PATH`. A Linux desktop *build* also needs WebKitGTK 4.1.

Desktop (live reload while hacking UI/Rust):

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

Day-to-day use: [docs/usage.md](docs/usage.md). Features and roadmap: [docs/roadmap.md](docs/roadmap.md). Architecture: [docs/architecture.md](docs/architecture.md). Assist: [docs/ai.md](docs/ai.md). Building: [docs/development.md](docs/development.md). Releasing / updates: [docs/releasing.md](docs/releasing.md). Large repos: [docs/large-repos.md](docs/large-repos.md).

## Versioning

Semantic versions, annotated tags (`v0.19.0`). See [CHANGELOG.md](CHANGELOG.md).

## License

MIT. See [LICENSE](LICENSE).
