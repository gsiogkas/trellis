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
