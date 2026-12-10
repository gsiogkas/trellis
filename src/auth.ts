/**
 * Login prompts for network commands.
 *
 * Git runs without a terminal, so a remote that needs credentials fails. When
 * the failure looks like a login problem the UI asks for credentials and
 * retries the same RPC once with `auth` (see crates/trellis-core/src/askpass.rs).
 */

/** RPCs that talk to a remote and may need a login. */
export const NETWORK_COMMANDS = new Set(["fetch", "pull", "push", "clone", "lfsPull", "lfsPush", "submoduleUpdate"]);

/** HTTPS asks for a username and password/token; SSH for a key passphrase (or account password). */
export type CredentialKind = "https" | "ssh";

export interface Credentials {
  username: string;
  password: string;
  passphrase: string;
}

export interface CredentialRequest {
  kind: CredentialKind;
  /** The Git error that triggered the prompt, shown under the form. */
  message: string;
  /** True after a previous answer was rejected. */
  retry: boolean;
}

const SSH_PATTERNS = ["permission denied (publickey", "incorrect passphrase", "enter passphrase"];
const HTTPS_PATTERNS = [
  "could not read username",
  "could not read password",
  "terminal prompts disabled",
  "authentication failed",
  "invalid username or password",
  "http basic: access denied",
  "the requested url returned error: 401",
  "the requested url returned error: 403",
];

/** Which credentials would help with this Git error, or null if it is not a login problem. */
export function credentialKind(message: string): CredentialKind | null {
  const lower = message.toLowerCase();
  // A changed or unknown host key is a trust decision, not a missing secret.
  if (lower.includes("host key verification failed")) return null;
  if (SSH_PATTERNS.some((pattern) => lower.includes(pattern))) return "ssh";
  if (HTTPS_PATTERNS.some((pattern) => lower.includes(pattern))) return "https";
  return null;
}

/** The `auth` object for one RPC. For SSH the one secret covers both a key passphrase and an account password. */
export function authArgs(kind: CredentialKind, answer: Credentials): Credentials {
  if (kind === "ssh") return { username: "", password: answer.passphrase, passphrase: answer.passphrase };
  return { username: answer.username, password: answer.password, passphrase: "" };
}
