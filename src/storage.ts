/**
 * Versioned migrations for settings kept in the WebView's localStorage.
 *
 * Every stored UI setting uses a `trellis-` key. When a release changes what a
 * key means or renames it, add a numbered migration here instead of special
 * cases in the loaders. Migrations run once, in order, before the store reads
 * anything (see the top of store.ts); the version reached is stored under
 * `trellis-storage-version`. Policy: docs/stability.md.
 */

/** The localStorage subset migrations need (tests pass a Map-backed fake). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const STORAGE_VERSION_KEY = "trellis-storage-version";

type Migration = (store: KeyValueStore) => void;

/** Migration N upgrades stored settings from version N-1 to N. Never edit a shipped one; add the next. */
const MIGRATIONS: Migration[] = [
  // 1 (0.31.0-alpha.6): 0.30.4 made the sidebar and context panes scale with
  // the window. Widths still equal to the old fixed defaults (260 / 340 px)
  // were never chosen by the user, so drop them and let the scaled default apply.
  (store) => {
    if (store.getItem("trellis-sidebar-width") === "260") store.removeItem("trellis-sidebar-width");
    if (store.getItem("trellis-context-width") === "340") store.removeItem("trellis-context-width");
  },
];

export const STORAGE_VERSION = MIGRATIONS.length;

/**
 * Bring stored settings up to {@link STORAGE_VERSION}. Settings written by a
 * newer Trellis (after a downgrade) are left alone rather than guessed at.
 */
export function migrateStorage(store: KeyValueStore): { from: number; to: number } {
  const raw = Number(store.getItem(STORAGE_VERSION_KEY) ?? "0");
  const from = Number.isInteger(raw) && raw >= 0 ? raw : 0;
  if (from >= STORAGE_VERSION) return { from, to: from };
  for (let version = from + 1; version <= STORAGE_VERSION; version += 1) {
    try {
      MIGRATIONS[version - 1](store);
    } catch {
      // A failed step must not stop the app from starting; defaults cover the rest.
    }
  }
  store.setItem(STORAGE_VERSION_KEY, String(STORAGE_VERSION));
  return { from, to: STORAGE_VERSION };
}
