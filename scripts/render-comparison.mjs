#!/usr/bin/env node
// Renders docs/images/comparison.png from scripts/comparison-data.mjs.
//
// Usage: npm run docs:comparison
//
// Update the data file first (one row/cell per changed fact, each traceable
// to docs/status-review.md), then run this to regenerate the PNG. Requires
// the Playwright Chromium browser the e2e setup already installs
// (`npx playwright install chromium` if it's missing locally).

import { chromium } from "@playwright/test";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { apps, sections, asOf } from "./comparison-data.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const pkg = JSON.parse(
  await (await import("node:fs/promises")).readFile(
    path.join(repoRoot, "package.json"),
    "utf8",
  ),
);
const version = pkg.version;

const dotIcon = (code) => {
  if (code === "y") return '<i class="y"></i>';
  if (code === "p") return '<i class="p"></i>';
  if (code === "u") return '<i class="u">?</i>';
  return '<i class="n"></i>'; // "n"
};

function renderHeader() {
  const cells = apps
    .map((a) => `<th${a.me ? ' class="me"' : ""}>${a.name}</th>`)
    .join("");
  return `<tr><th>&nbsp;</th>${cells}</tr>`;
}

function renderSection(section) {
  // Section header row: keep the Trellis column tinted so the highlight
  // band runs continuously instead of breaking at each section divider.
  const meIndex = apps.findIndex((a) => a.me);
  const beforeMe = meIndex; // columns before the highlighted one
  const afterMe = apps.length - meIndex - 1;
  const headerRow = `<tr class="section">
    <td>${section.title}</td>
    ${beforeMe > 0 ? `<td colspan="${beforeMe}"></td>` : ""}
    <td class="me"></td>
    ${afterMe > 0 ? `<td colspan="${afterMe}"></td>` : ""}
  </tr>`;

  const rows = section.rows
    .map((row) => {
      const cells = row.values
        .map((v, i) => {
          const meClass = apps[i].me ? " me" : "";
          const content = row.type === "dot" ? dotIcon(v) : v;
          return `<td class="${meClass.trim()}">${content}</td>`;
        })
        .join("");
      const rowClass = row.type === "text" ? ' class="text"' : "";
      return `<tr${rowClass}><td>${row.label}</td>${cells}</tr>`;
    })
    .join("\n");

  return headerRow + "\n" + rows;
}

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1480px;font-family:Inter,"Segoe UI",Roboto,"Noto Sans",sans-serif;background:#0f1419;color:#e6edf3;padding:44px 56px 40px}
h1{font-size:30px;font-weight:700;letter-spacing:-.5px}
h1 span{color:#56d364}
.sub{color:#8b949e;font-size:16px;margin-top:6px}
table{width:100%;border-collapse:separate;border-spacing:0;margin-top:26px;font-size:14px}
th{color:#8b949e;font-weight:600;font-size:12.5px;text-transform:uppercase;letter-spacing:.4px;text-align:center;padding:0 4px 12px;vertical-align:bottom}
th:first-child{text-align:left;font-size:12px}
td{padding:10px 4px;text-align:center;border-top:1px solid #1c2127;vertical-align:middle;line-height:1.25}
td:first-child{text-align:left;font-weight:600;font-size:14px;color:#c9d1d9;padding-left:0}
tr.section td{border-top:none;padding-top:20px;padding-bottom:4px;color:#56d364;font-size:11.5px;text-transform:uppercase;letter-spacing:.6px;font-weight:700}
tr.text td{font-size:12px;color:#aab3bd}
td.me{background:rgba(86,211,100,.07)}
th.me{color:#56d364}
.y,.p,.n,.u{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:50%;vertical-align:middle;font-size:10px;font-weight:700}
.y{background:#56d364}
.p{background:linear-gradient(90deg,#d29922 50%,transparent 50%);border:2px solid #d29922}
.n{border:2px solid #333b44}
.u{border:2px solid #484f58;color:#8b949e}
.foot{margin-top:24px;display:flex;justify-content:space-between;color:#6e7681;font-size:12.5px;flex-wrap:wrap;gap:8px 20px}
.legend span{margin-right:16px;white-space:nowrap}
.legend i{margin-right:5px}
</style></head><body>
<h1>Trellis <span>v${version}</span> vs. the field</h1>
<div class="sub">Every value here is drawn straight from Trellis's own written status review &mdash; including the ones that don't flatter it.</div>
<table>
${renderHeader()}
${sections.map(renderSection).join("\n")}
</table>
<div class="foot">
<div class="legend"><span><i class="y"></i>Solid / mature</span><span><i class="p"></i>Present, partial or young</span><span><i class="n"></i>Absent</span><span><i class="u">?</i>Not verified</span></div>
<div>Source: docs/status-review.md, self-assessed &middot; ${asOf}</div>
</div>
</body></html>`;

const tmp = await mkdtemp(path.join(tmpdir(), "trellis-comparison-"));
const htmlPath = path.join(tmp, "table.html");
await writeFile(htmlPath, html, "utf8");

const outDir = path.join(repoRoot, "docs", "images");
await mkdir(outDir, { recursive: true });
const outPath = path.join(outDir, "comparison.png");

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1480, height: 800 },
  deviceScaleFactor: 2,
});
await page.goto(`file://${htmlPath}`);
await page.screenshot({ path: outPath, fullPage: true });
await browser.close();

console.log(`Wrote ${path.relative(repoRoot, outPath)}`);
