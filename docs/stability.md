# Stability and versioning

What a Trellis version number promises, how often releases happen, and what happens to your settings when you upgrade.

## Where Trellis is

**Alpha.** Features are still being added and reshaped, and real-world use is thin. Expect rough edges and report them. Your repositories are only ever changed through `git`, the same way a terminal would, so an alpha bug should cost you a wrong click, not your history. Still, keep pushing your work somewhere.

## Version numbers

Trellis uses [Semantic Versioning](https://semver.org) with pre-release tags: `0.MINOR.PATCH[-alpha.N | -beta.N | -rc.N]`.

| Part | Changes when |
| --- | --- |
| `-alpha.N` | Each alpha release on the way to `0.MINOR.0`. Features may be added, changed or removed between alphas. |
| `-beta.N` | Feature freeze for that minor: only fixes, docs, performance. Entered once the alpha has had outside testing. |
| `-rc.N` | Believed releasable; only blocking fixes. |
| `PATCH` | Fixes to a released `0.MINOR.0`, no new features. |
| `MINOR` | A new feature line. While below 1.0 this can also carry breaking changes, listed under **Breaking** in the changelog. |
| `1.0.0` | A promise: no breaking changes to settings, keyboard shortcuts, or command-line behavior until 2.0. |

The early history (0.6 → 0.31 in about two weeks) bumped the minor version for nearly every feature, so those numbers say little. From 0.31 on:

- **Batch releases.** A release groups related work, is checked against the release-candidate list in [releasing.md](releasing.md) (including `npm run test:e2e`), and gets a changelog entry. No more than about one alpha a week unless a security fix needs to go out.
- **The minor version moves at milestones**, not per feature. 0.31 is the current alpha line; 0.32 starts when 0.31 goes to beta.
- **Security fixes** ship as soon as they are ready, as the next alpha / patch.

## Changelog

Every release has a section in [CHANGELOG.md](../CHANGELOG.md), newest first. From 0.31.0-alpha.6 entries are grouped as **Added**, **Changed**, **Fixed**, **Security**, and, when anything you rely on stops working the old way, **Breaking**, which always says what to do about it.

## Your settings across upgrades

Trellis keeps state in two places:

| What | Where | Upgrade rule |
| --- | --- | --- |
| UI settings: theme, layout, pane widths, open tabs, identity profiles, keybindings, diff layout | WebView `localStorage`, keys starting `trellis-` | Versioned migrations in `src/storage.ts` run once at startup, in order, before anything reads a setting. The version reached is stored as `trellis-storage-version`. |
| Core settings: recent repositories, Git engine choice, AI assist settings, trusted repositories | JSON files in the Trellis config folder (`~/.config/trellis` on Linux; override with `TRELLIS_CONFIG_DIR`) | Fields are added with defaults, never repurposed. A missing or unreadable field falls back to its default instead of failing. |

Rules for changes:

1. **Never change what an existing key means.** Add a new key, migrate the old one in a new numbered step in `src/storage.ts` (with a test in `tests/storage.test.mjs`), and leave old values readable for at least one minor version.
2. **Downgrades do not destroy settings.** If stored settings come from a newer Trellis, migrations leave them alone; an older Trellis falls back to defaults for anything it does not understand.
3. **Moves carry data along.** When the app ID changed to `dev.gsiogkas.trellis`, the desktop app copied WebView storage from the old ID on first launch (`src-tauri/src/migrate.rs`). Any future move of storage does the same.
4. Anything that cannot be migrated is listed under **Breaking** in the changelog.

## What is not stable yet

- The RPC command names and JSON shapes between the UI and `trellis-core` are internal and change freely.
- The browser-mode server (`npm run server`) is a development tool, not an API.
- Command-line options beyond `trellis [path]` may change.
