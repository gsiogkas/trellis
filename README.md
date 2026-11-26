# Trellis

A fast, cross-platform Git client for macOS, Windows, and Linux. Graph-first and dense, in the spirit of Fork, without locking you to one operating system.

**Version 0.1.0** is the application shell: Tauri 2, a SolidJS frontend, and the workspace that later crates plug into. Git workflows land in the following releases.

## Stack

| Layer | Choice |
| --- | --- |
| Shell | Tauri 2 |
| Backend | Rust |
| Git reads and writes | System `git` (hooks, signing, SSH, credentials) |
| Frontend | TypeScript + SolidJS + Vite |
| Desktop packaging | Tauri bundles |

Git operations go through the `git` binary on purpose. That keeps hooks, commit signing, credential helpers, and rebase behavior aligned with the Git you already use. The UI never shells out itself; it talks to Rust over Tauri IPC, or to a local HTTP server during browser development.

## Development

Requirements: Node.js 22+, Rust stable, and a system `git`. Desktop dev on Linux also needs WebKitGTK 4.1.

```bash
npm install
npm run tauri dev
```

The frontend alone:

```bash
npm run dev
```

Vite serves the UI at `http://localhost:1420`.

## Versioning

Trellis uses semantic versions and annotated git tags (`v0.1.0`, `v0.2.0`, …). See `CHANGELOG.md`.

## License

MIT. See `LICENSE`.
