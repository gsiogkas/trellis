import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { bigRepo, commitAll, freshDir, git, idle, initRepo, openRepo, write } from "./helpers";

test("stage a hunk in split view, commit, and push", async ({ page }) => {
  const repo = initRepo("commit-push");
  const remote = freshDir("commit-push-remote");
  git(remote, "init", "-q", "--bare", "-b", "main");
  write(repo, "a.txt", "one\ntwo\nthree\n");
  commitAll(repo, "first");
  git(repo, "remote", "add", "origin", remote);
  git(repo, "push", "-q", "-u", "origin", "main");
  write(repo, "a.txt", "one\nTWO\nthree\nfour\n");

  await openRepo(page, repo);
  await page.getByRole("button", { name: "M a.txt" }).click();
  await page.getByRole("button", { name: "Split" }).click();
  // Old text on the left, new on the right, one row per change.
  await expect(page.locator(".diff-pair")).toHaveCount(4);
  await page.getByRole("button", { name: "Stage hunk" }).click();
  await idle(page);
  expect(git(repo, "diff", "--cached", "--name-only")).toBe("a.txt");

  await page.getByPlaceholder("Short summary (50–72 chars ideal)").fill("Shout two, add four");
  // The label carries the staged count ("Commit 1").
  await page.getByRole("button", { name: /^Commit( \d+)?$/ }).click();
  await idle(page);
  await expect.poll(() => git(repo, "log", "-1", "--format=%s")).toBe("Shout two, add four");
  expect(git(repo, "status", "--porcelain")).toBe("");

  await page.getByRole("button", { name: "Push", exact: true }).click();
  await idle(page);
  await expect.poll(() => git(remote, "rev-parse", "main")).toBe(git(repo, "rev-parse", "HEAD"));
});

test("resolve a merge conflict in the merge editor and finish the merge", async ({ page }) => {
  const repo = initRepo("conflict");
  write(repo, "story.txt", "start\n");
  commitAll(repo, "base");
  git(repo, "switch", "-q", "-c", "feature");
  write(repo, "story.txt", "feature ending\n");
  commitAll(repo, "feature ending");
  git(repo, "switch", "-q", "main");
  write(repo, "story.txt", "main ending\n");
  commitAll(repo, "main ending");
  expect(() => git(repo, "merge", "-q", "feature")).toThrow();

  await openRepo(page, repo);
  await expect(page.getByText("Merge in progress")).toBeVisible();
  await page.getByRole("button", { name: "Merge…" }).click();
  const editor = page.getByRole("dialog");
  await expect(editor.getByRole("heading", { name: "Merge conflict" })).toBeVisible();
  await editor.locator(".conflict-panes").getByRole("button", { name: "Result", exact: true }).click();
  await editor.locator("textarea.conflict-editor").fill("both endings\n");
  await editor.getByRole("button", { name: "Save & stage" }).click();
  await idle(page);
  await expect.poll(() => git(repo, "diff", "--name-only", "--diff-filter=U")).toBe("");

  await page.locator(".banner").getByRole("button", { name: "Continue" }).click();
  await idle(page);
  await expect.poll(() => existsSync(join(repo, ".git", "MERGE_HEAD"))).toBe(false);
  expect(readFileSync(join(repo, "story.txt"), "utf8")).toBe("both endings\n");
  // A real merge commit: two parents.
  expect(git(repo, "log", "-1", "--format=%P").split(" ")).toHaveLength(2);
});

test("interactive rebase folds a commit into the one before it", async ({ page }) => {
  const repo = initRepo("rebase");
  write(repo, "a.txt", "base\n");
  commitAll(repo, "base");
  write(repo, "b.txt", "one\n");
  commitAll(repo, "add b");
  write(repo, "c.txt", "one\n");
  commitAll(repo, "add c");
  write(repo, "c.txt", "one\ntwo\n");
  commitAll(repo, "fix c");

  await openRepo(page, repo);
  await page.getByRole("tab", { name: "History" }).click();
  await page.locator(".history-scroll .commit", { hasText: "base" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rebase onto…" }).click();
  const plan = page.getByRole("dialog");
  await expect(plan.getByRole("heading", { name: "Interactive rebase" })).toBeVisible();
  const rows = plan.locator(".rebase-list li");
  await expect(rows).toHaveCount(3);
  await rows.filter({ hasText: "fix c" }).locator("select").selectOption("fixup");
  await plan.getByRole("button", { name: "Start rebase" }).click();
  await idle(page);

  await expect.poll(() => git(repo, "log", "--format=%s")).toBe("add c\nadd b\nbase");
  expect(readFileSync(join(repo, "c.txt"), "utf8")).toBe("one\ntwo\n");
  expect(git(repo, "status", "--porcelain")).toBe("");
});

test("file history follows a rename and code search finds a change", async ({ page }) => {
  const repo = initRepo("search");
  write(repo, "old.txt", "hello\n");
  commitAll(repo, "add old");
  write(repo, "other.txt", "noise\n");
  commitAll(repo, "unrelated");
  git(repo, "mv", "old.txt", "new.txt");
  commitAll(repo, "rename");
  write(repo, "new.txt", "hello\nneedle()\n");
  commitAll(repo, "call needle");

  await openRepo(page, repo);
  await page.getByRole("tab", { name: "History" }).click();
  const subjects = page.locator(".history-scroll .commit strong");

  await page.getByLabel("Search by").selectOption("file");
  await page.locator("#history-search").fill("new.txt");
  await page.locator("#history-search").press("Enter");
  await expect(subjects).toHaveText(["call needle", "rename", "add old"]);

  await page.getByLabel("Search by").selectOption("code");
  await page.locator("#history-search").fill("needle()");
  await page.locator("#history-search").press("Enter");
  await expect(subjects).toHaveText(["call needle"]);

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(subjects).toHaveCount(4);
});

test("a refused fetch asks for a login and sends it to the remote", async ({ page }) => {
  // An HTTP remote that refuses everything and records what Git sends.
  const seen: string[] = [];
  const server = createServer((request, response) => {
    if (request.headers.authorization) seen.push(request.headers.authorization);
    response.writeHead(401, { "WWW-Authenticate": 'Basic realm="e2e"', "Content-Length": "0" });
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const repo = initRepo("login");
    write(repo, "a.txt", "one\n");
    commitAll(repo, "first");
    git(repo, "remote", "add", "origin", `http://127.0.0.1:${port}/repo.git`);

    await openRepo(page, repo);
    await page.getByRole("button", { name: "Fetch", exact: true }).click();
    const login = page.getByRole("dialog", { name: "Sign in to the remote" });
    await expect(login).toBeVisible();
    await login.getByLabel("Username").fill("ada");
    await login.getByLabel("Password or token").fill("t0ken");
    await login.getByRole("button", { name: "Sign in" }).click();

    // The remote rejects it, so the prompt comes back saying so.
    await expect(login.getByText("Those credentials were not accepted")).toBeVisible();
    expect(seen).toContain(`Basic ${Buffer.from("ada:t0ken").toString("base64")}`);
    await login.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator(".toast.error")).toContainText("Authentication failed");
  } finally {
    server.close();
  }
});

test("removing a worktree with local changes asks again before deleting them", async ({ page }) => {
  const repo = initRepo("worktree");
  write(repo, "a.txt", "one\n");
  commitAll(repo, "first");
  const tree = join(freshDir("worktree-linked"), "linked");
  git(repo, "worktree", "add", "-q", "-b", "side", tree);
  write(tree, "unsaved.txt", "work in progress\n");

  await openRepo(page, repo);
  await page.getByRole("tab", { name: "Worktrees" }).click();
  const row = page.locator(".side-list li", { hasText: "side" });
  await row.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();

  // Git refused the plain remove; nothing is gone yet.
  const second = page.getByRole("dialog");
  await expect(second.getByRole("heading", { name: "Delete the worktree with its changes?" })).toBeVisible();
  expect(existsSync(join(tree, "unsaved.txt"))).toBe(true);
  await second.getByRole("button", { name: "Cancel" }).click();
  expect(existsSync(join(tree, "unsaved.txt"))).toBe(true);

  await row.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete with changes" }).click();
  await idle(page);
  await expect.poll(() => existsSync(tree)).toBe(false);
  expect(git(repo, "branch", "--list", "side")).toContain("side");
});

test("a repository whose config runs commands is not opened until trusted", async ({ page, browser }) => {
  test.skip(process.platform === "win32", "the probe command is POSIX sh");
  const repo = initRepo("trust");
  write(repo, "a.txt", "one\n");
  commitAll(repo, "first");
  // core.fsmonitor runs on every `git status`.
  const marker = join(freshDir("trust-marker"), "ran");
  git(repo, "config", "core.fsmonitor", `touch '${marker}'; false`);

  await page.goto("/");
  await page.getByPlaceholder("Path to a repository").fill(repo);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  const ask = page.getByRole("dialog");
  await expect(ask.getByRole("heading", { name: "Trust this repository?" })).toBeVisible();
  await expect(ask).toContainText("core.fsmonitor");
  expect(existsSync(marker)).toBe(false);

  await ask.getByRole("button", { name: "Don't open" }).click();
  await expect(page.getByRole("tablist", { name: "Workspace mode" })).toHaveCount(0);
  expect(existsSync(marker)).toBe(false);

  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Trust and open" }).click();
  await expect(page.getByRole("tablist", { name: "Workspace mode" })).toBeVisible();
  // Only now, with consent, has Git run the repository's command.
  await expect.poll(() => existsSync(marker)).toBe(true);

  // Remembered: a new window opens it without asking.
  const again = await browser.newPage();
  await openRepo(again, repo);
  await again.close();

  // Changed commands are asked about again.
  git(repo, "config", "core.fsmonitor", `touch '${marker}.2'; false`);
  const changed = await browser.newPage();
  await changed.goto("/");
  await changed.getByPlaceholder("Path to a repository").fill(repo);
  await changed.getByRole("button", { name: "Open", exact: true }).click();
  await expect(changed.getByRole("dialog").getByRole("heading", { name: "Trust this repository?" })).toBeVisible();
  await changed.close();
});

test("history pages load on scroll past the first page, down to the root", async ({ page }) => {
  const repo = bigRepo("paging", 2_500);
  const total = Number(git(repo, "rev-list", "--all", "--count"));
  await openRepo(page, repo);
  await page.getByRole("tab", { name: "History" }).click();
  const scroller = page.locator(".history-scroll");
  // The first page only.
  await expect(page.locator("footer.statusbar")).toContainText("300 commits loaded");

  // Keep scrolling to the bottom until every commit is loaded.
  await expect
    .poll(
      async () => {
        await scroller.evaluate((element) => element.scrollTo(0, element.scrollHeight));
        return page.locator("footer.statusbar").textContent();
      },
      { timeout: 30_000, intervals: [100, 250, 500] },
    )
    .toContain(`${total} commits loaded`);
  await scroller.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await expect(page.locator(".history-scroll .commit strong").last()).toHaveText("root commit");

  // Rows from different pages are drawn at one shared graph width.
  const widths = await page.locator(".history-scroll svg.graph").evaluateAll((svgs) =>
    [...new Set(svgs.map((svg) => svg.getAttribute("width")))],
  );
  expect(widths).toHaveLength(1);
});
