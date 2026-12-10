// Run with: npm run test:ui
// The History search box sends one of three filters to the `log` RPC.
import { test } from "node:test";
import assert from "node:assert/strict";
import { searchArgs } from "../src/search.ts";

test("message search greps every ref", () => {
  assert.deepEqual(searchArgs("message", "fix crash", false), { limit: 200, all: true, grep: "fix crash" });
});

test("code search uses the pickaxe and the current graph scope", () => {
  assert.deepEqual(searchArgs("code", "needle()", false), { limit: 200, all: false, pickaxe: "needle()" });
  assert.equal(searchArgs("code", "x", true).grep, undefined);
});

test("file history sends a repository-relative path", () => {
  assert.deepEqual(searchArgs("file", "./src/main.rs", true), { limit: 1000, all: true, path: "src/main.rs" });
  assert.equal(searchArgs("file", "src/a.ts", true).pickaxe, undefined);
});
