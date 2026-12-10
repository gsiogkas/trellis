// Run with: npm run test:ui
// Which Git errors open the login prompt, and what the retry sends.
import { test } from "node:test";
import assert from "node:assert/strict";
import { authArgs, credentialKind, NETWORK_COMMANDS } from "../src/auth.ts";

test("HTTPS login failures ask for a username and token", () => {
  // Exact wording from crates/trellis-server/tests/askpass.rs (no credentials).
  assert.equal(
    credentialKind("fatal: could not read Username for 'http://127.0.0.1:1': terminal prompts disabled"),
    "https",
  );
  assert.equal(credentialKind("remote: Invalid username or password.\nfatal: Authentication failed for 'https://x/'"), "https");
  assert.equal(credentialKind("fatal: unable to access 'https://x/': The requested URL returned error: 403"), "https");
});

test("SSH key failures ask for a passphrase", () => {
  assert.equal(credentialKind("git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository."), "ssh");
});

test("other failures do not prompt", () => {
  assert.equal(credentialKind("Host key verification failed.\nfatal: Could not read from remote repository."), null);
  assert.equal(credentialKind("! [rejected] main -> main (non-fast-forward)"), null);
  assert.equal(credentialKind("fatal: 'origin' does not appear to be a git repository"), null);
});

test("the retry sends only what the remote kind uses", () => {
  const typed = { username: "ada", password: "tok", passphrase: "tok" };
  assert.deepEqual(authArgs("https", typed), { username: "ada", password: "tok", passphrase: "" });
  assert.deepEqual(authArgs("ssh", { username: "", password: "", passphrase: "pw" }), {
    username: "",
    password: "pw",
    passphrase: "pw",
  });
});

test("only remote-facing commands can prompt", () => {
  for (const cmd of ["fetch", "pull", "push", "clone"]) assert.ok(NETWORK_COMMANDS.has(cmd));
  for (const cmd of ["commit", "runShell", "log"]) assert.ok(!NETWORK_COMMANDS.has(cmd));
});
