import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";

const ROOT = mkdtempSync(join(tmpdir(), "trellis-e2e-repos-"));

/** Git with a fixed identity and no user config, so the host's settings cannot change results. */
export function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "E2E",
      GIT_AUTHOR_EMAIL: "e2e@example.com",
      GIT_COMMITTER_NAME: "E2E",
      GIT_COMMITTER_EMAIL: "e2e@example.com",
      GIT_TERMINAL_PROMPT: "0",
    },
  }).trim();
}

/** A fresh folder under this run's temp root. */
export function freshDir(name: string): string {
  const dir = mkdtempSync(join(ROOT, `${name}-`));
  return dir;
}

/**
 * A new repository on `main`. Identity and an empty credential helper live in
 * the repo config, because Trellis runs Git with the user's real global config.
 */
export function initRepo(name: string): string {
  const dir = freshDir(name);
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.name", "E2E");
  git(dir, "config", "user.email", "e2e@example.com");
  git(dir, "config", "commit.gpgsign", "false");
  git(dir, "config", "credential.helper", "");
  return dir;
}

export function write(dir: string, path: string, text: string) {
  const full = join(dir, path);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, text);
}

export function commitAll(dir: string, message: string) {
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", message);
}

/** Open `path` from the welcome screen and wait for the workspace. */
export async function openRepo(page: Page, path: string) {
  await page.goto("/");
  await page.getByPlaceholder("Path to a repository").fill(path);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("tablist", { name: "Workspace mode" })).toBeVisible();
}

/** Wait until no Git operation is running (the status bar busy label is gone). */
export async function idle(page: Page) {
  await expect(page.locator(".progress")).toHaveCount(0);
}

/**
 * A repository with `count` commits on main and a side branch merged back
 * every 50 commits, built with `git fast-import` (seconds, not minutes).
 */
export function bigRepo(name: string, count: number): string {
  const dir = initRepo(name);
  const lines: string[] = [];
  let mark = 0;
  let mainMark = 0;
  const when = 1_700_000_000;
  const blob = (text: string) => `data ${Buffer.byteLength(text)}\n${text}`;
  for (let i = 0; i < count; i += 1) {
    if (i > 0 && i % 50 === 0) {
      mark += 1;
      const side = mark;
      lines.push(`commit refs/heads/side`, `mark :${side}`, `committer E2E <e2e@example.com> ${when + i * 60 - 30} +0000`);
      lines.push(blob(`side ${i}\n`), `from :${mainMark}`, `M 644 inline side.txt`, blob(`${i}\n`));
      mark += 1;
      lines.push(`commit refs/heads/main`, `mark :${mark}`, `committer E2E <e2e@example.com> ${when + i * 60} +0000`);
      lines.push(blob(`merge ${i}\n`), `from :${mainMark}`, `merge :${side}`, `M 644 inline main.txt`, blob(`${i}\n`));
      mainMark = mark;
      continue;
    }
    mark += 1;
    lines.push(`commit refs/heads/main`, `mark :${mark}`, `committer E2E <e2e@example.com> ${when + i * 60} +0000`);
    lines.push(blob(i === 0 ? "root commit\n" : `main ${i}\n`));
    if (mainMark) lines.push(`from :${mainMark}`);
    lines.push(`M 644 inline main.txt`, blob(`${i}\n`));
    mainMark = mark;
  }
  execFileSync("git", ["fast-import", "--quiet"], { cwd: dir, input: lines.join("\n") + "\n" });
  git(dir, "reset", "-q", "--hard", "main");
  return dir;
}
