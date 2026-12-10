// Run with: npm run test:ui
// Stored UI settings are upgraded once, in order, and never downgraded.
import { test } from "node:test";
import assert from "node:assert/strict";
import { migrateStorage, STORAGE_VERSION, STORAGE_VERSION_KEY } from "../src/storage.ts";

function fakeStore(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

test("a fresh install is stamped with the current version", () => {
  const store = fakeStore();
  assert.deepEqual(migrateStorage(store), { from: 0, to: STORAGE_VERSION });
  assert.equal(store.getItem(STORAGE_VERSION_KEY), String(STORAGE_VERSION));
});

test("old fixed pane widths are dropped, chosen widths kept", () => {
  const untouched = fakeStore({ "trellis-sidebar-width": "260", "trellis-context-width": "340", "trellis-theme": "slate" });
  migrateStorage(untouched);
  assert.equal(untouched.getItem("trellis-sidebar-width"), null);
  assert.equal(untouched.getItem("trellis-context-width"), null);
  assert.equal(untouched.getItem("trellis-theme"), "slate");

  const resized = fakeStore({ "trellis-sidebar-width": "300", "trellis-context-width": "420" });
  migrateStorage(resized);
  assert.equal(resized.getItem("trellis-sidebar-width"), "300");
  assert.equal(resized.getItem("trellis-context-width"), "420");
});

test("migrations run once", () => {
  const store = fakeStore();
  migrateStorage(store);
  // A width of 260 chosen after migrating is the user's choice now.
  store.setItem("trellis-sidebar-width", "260");
  assert.deepEqual(migrateStorage(store), { from: STORAGE_VERSION, to: STORAGE_VERSION });
  assert.equal(store.getItem("trellis-sidebar-width"), "260");
});

test("settings from a newer Trellis are left alone", () => {
  const store = fakeStore({ [STORAGE_VERSION_KEY]: String(STORAGE_VERSION + 5), "trellis-sidebar-width": "260" });
  assert.deepEqual(migrateStorage(store), { from: STORAGE_VERSION + 5, to: STORAGE_VERSION + 5 });
  assert.equal(store.getItem("trellis-sidebar-width"), "260");
  assert.equal(store.getItem(STORAGE_VERSION_KEY), String(STORAGE_VERSION + 5));
});

test("a garbage version is treated as unversioned", () => {
  const store = fakeStore({ [STORAGE_VERSION_KEY]: "banana" });
  assert.equal(migrateStorage(store).from, 0);
});
