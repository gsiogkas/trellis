# Trellis

A fast, cross-platform Git client for macOS, Windows, and Linux. Graph-first and dense, in the spirit of Fork, without locking you to one operating system.

**Version 0.13.3** is a working client for everyday Git. See [docs/roadmap.md](docs/roadmap.md) for the full feature list and what is still ahead.

## Run it

Requirements: Node.js 22+, Rust stable, and Git on your `PATH`. A Linux desktop build also needs WebKitGTK 4.1.

Desktop app:

```bash
npm install
npm run tauri dev
```

Browser, with the local API (useful while developing the interface):

```bash
npm install
npm run server
npm run dev
```

Open `http://127.0.0.1:1420`, paste a repository folder, and choose **Open**. The API listens on `127.0.0.1:4737`.

Day-to-day use is in [docs/usage.md](docs/usage.md). Features and roadmap: [docs/roadmap.md](docs/roadmap.md). Architecture: [docs/architecture.md](docs/architecture.md). Assist: [docs/ai.md](docs/ai.md). Building: [docs/development.md](docs/development.md). Large repos: [docs/large-repos.md](docs/large-repos.md).

## Versioning

Semantic versions, annotated tags (`v0.3.0`). See [CHANGELOG.md](CHANGELOG.md).

## License

MIT. See [LICENSE](LICENSE).
