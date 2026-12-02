# Branding

- `logo.svg` — Trellis mark (README + in-app welcome).
- `screenshot.png` — History / Timeline canvas for the README.
- `trellis-icon-1024.png` — master app icon (source for `npx tauri icon`).
- Platform icons are generated into `src-tauri/icons/` and used by desktop installs.

Regenerate after changing the master:

```bash
npx tauri icon branding/trellis-icon-1024.png -o src-tauri/icons
```
