// Run with: npm run test:ui  (node --experimental-strip-types --test tests/)
// highlightCode's output goes into innerHTML, so file contents must never
// come out as live markup, whatever language the path maps to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { highlightCode } from "../src/highlight.ts";

const PAYLOADS = [
  `<img src=x onerror="alert(1)">`,
  `{"a": 1} <script>alert(1)</script>`,
  `body { color: red; } <img src=x onerror=alert(1)>`,
  `- item <img src=x onerror=alert(1)> \`code\``,
  `<div class="x" onclick='alert(1)'><!-- c --></div>`,
  `key = "<svg onload=alert(1)>"`,
];
const LANGUAGES = ["plain", "json", "md", "css", "html", "toml", "yaml", "js", "py", "rust", "shell"];

/** Drops the highlighter's own `<span class="tok-…">` / `</span>` tags; anything left that looks like a tag is injected. */
function strayTags(html) {
  return html.replace(/<span class="tok-[a-z]+">|<\/span>/g, "").match(/<[a-zA-Z!/]/g) ?? [];
}

/** Undoes the highlighter's markup and escaping; must give back the input exactly. */
function plainText(html) {
  return html
    .replace(/<span class="tok-[a-z]+">|<\/span>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

for (const language of LANGUAGES) {
  test(`${language}: no injected markup and text survives`, () => {
    for (const payload of PAYLOADS) {
      const html = highlightCode(payload, language);
      assert.deepEqual(strayTags(html), [], `${language} leaked markup for ${payload}: ${html}`);
      assert.equal(plainText(html), payload, `${language} changed the text of ${payload}`);
    }
  });
}

test("json keys, strings and literals still get colored", () => {
  const html = highlightCode(`{"name": "trellis", "ok": true, "n": 3}`, "json");
  assert.match(html, /tok-key">&quot;name&quot;/);
  assert.match(html, /tok-string">&quot;trellis&quot;/);
  assert.match(html, /tok-keyword">true/);
  assert.match(html, /tok-number">3/);
});

test("html tag names and attributes still get colored", () => {
  const html = highlightCode(`<a href="x">`, "html");
  assert.match(html, /&lt;<span class="tok-keyword">a<\/span>/);
  assert.match(html, /tok-key">href/);
  assert.match(html, /tok-string">&quot;x&quot;/);
});
