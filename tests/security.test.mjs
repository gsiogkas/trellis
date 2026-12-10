// Run with: npm run test:ui
// Guards for the two things that keep repository content from running as
// code in the window: a strict CSP, and innerHTML fed only by highlightCode.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const conf = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
const csp = conf.app.security.csp;

test("the desktop window has a CSP object", () => {
  assert.equal(typeof csp, "object", "app.security.csp must not be null or a string");
});

test("scripts only come from the app bundle", () => {
  assert.equal(csp["script-src"], "'self'");
  for (const directive of ["default-src", "script-src"]) {
    assert.doesNotMatch(csp[directive], /unsafe-inline|unsafe-eval|\*|https?:|data:|blob:/, directive);
  }
});

test("no plugins, frames, base rewrites or form posts", () => {
  assert.equal(csp["object-src"], "'none'");
  assert.equal(csp["frame-src"], "'none'");
  assert.equal(csp["base-uri"], "'none'");
  assert.equal(csp["form-action"], "'none'");
});

test("the window only talks to the app and Tauri IPC", () => {
  const sources = csp["connect-src"].split(/\s+/);
  for (const source of sources) {
    assert.ok(["'self'", "ipc:", "http://ipc.localhost"].includes(source), `unexpected connect-src ${source}`);
  }
});

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(tsx?|jsx?)$/.test(entry.name) ? [path] : [];
  });
}

test("innerHTML only ever receives highlightCode output", () => {
  const src = fileURLToPath(new URL("../src", import.meta.url));
  let sinks = 0;
  for (const file of sourceFiles(src)) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function\(/, file);
    for (const match of text.matchAll(/innerHTML=\{([^}]*)\}/g)) {
      sinks += 1;
      const expr = match[1].trim();
      if (expr.startsWith("highlightCode(")) continue;
      // `name` or `name()`, optionally `|| " "`: name must be defined from highlightCode in the same file.
      const name = expr.match(/^([A-Za-z_$][\w$]*)/)?.[1];
      assert.ok(name, `${file}: innerHTML={${expr}}`);
      const defined = new RegExp(`const ${name} = (createMemo\\(\\(\\) => )?highlightCode\\(`).test(text);
      assert.ok(defined, `${file}: innerHTML={${expr}} is not highlightCode output`);
    }
  }
  assert.ok(sinks > 0, "expected to find the highlighter's innerHTML sinks");
});
