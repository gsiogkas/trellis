// Every place that records the app version must agree with package.json, so a
// release bump cannot leave one behind (the Welcome screen showed 0.23.0).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const version = JSON.parse(read("package.json")).version;

test("tauri.conf.json matches package.json", () => {
  assert.equal(JSON.parse(read("src-tauri/tauri.conf.json")).version, version);
});

test("Cargo workspace version matches package.json", () => {
  const workspace = read("Cargo.toml").split("[workspace.package]")[1] ?? "";
  assert.equal(/^version\s*=\s*"([^"]+)"/m.exec(workspace)?.[1], version);
});

test("package-lock.json matches package.json", () => {
  assert.equal(JSON.parse(read("package-lock.json")).version, version);
});

test("UI fallback version in src/api.ts matches package.json", () => {
  assert.equal(/export const VERSION = "([^"]+)"/.exec(read("src/api.ts"))?.[1], version);
});

test("CHANGELOG has a section for this version", () => {
  assert.ok(read("CHANGELOG.md").includes(`## ${version}`), `CHANGELOG.md has no "## ${version}"`);
});
