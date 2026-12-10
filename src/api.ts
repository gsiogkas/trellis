import { authArgs, credentialKind, NETWORK_COMMANDS, type CredentialRequest, type Credentials } from "./auth";

export const VERSION = "0.31.0-alpha.5";

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

type CredentialPrompt = (request: CredentialRequest) => Promise<Credentials | null>;
let credentialPrompt: CredentialPrompt | null = null;

/** Register the UI that asks for a login when a network command is refused. */
export function setCredentialPrompt(prompt: CredentialPrompt | null) {
  credentialPrompt = prompt;
}

/** Most attempts with typed credentials before the original error is shown. */
const LOGIN_ATTEMPTS = 3;

export async function rpc<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!NETWORK_COMMANDS.has(cmd)) return call<T>(cmd, args);
  let attempt = 0;
  let current = args;
  for (;;) {
    try {
      return await call<T>(cmd, current);
    } catch (error) {
      const message = errorText(error);
      const kind = credentialKind(message);
      if (!kind || !credentialPrompt || attempt >= LOGIN_ATTEMPTS) throw error;
      const answer = await credentialPrompt({ kind, message, retry: attempt > 0 });
      if (!answer) throw error;
      attempt += 1;
      current = { ...args, auth: authArgs(kind, answer) };
    }
  }
}

async function call<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  if (isTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<T>("rpc", { cmd, args });
  }
  const response = await fetch("/api/rpc", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cmd, args }),
  });
  let body: { data?: T; error?: string } = {};
  try {
    body = await response.json();
  } catch {
    body = {};
  }
  if (!response.ok) {
    throw new Error(body.error || `Request failed (${response.status})`);
  }
  return body.data as T;
}

export async function pickDirectory(): Promise<string | null> {
  if (!isTauri()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ directory: true, multiple: false, title: "Open a Git repository" });
  return typeof picked === "string" ? picked : null;
}

/** Folder from `trellis .` / `trellis /path` when launched as a desktop app. */
export async function launchPath(): Promise<string | null> {
  if (!isTauri()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  const path = await invoke<string | null>("launch_path");
  return path && path.trim() ? path : null;
}

export async function quitApp(): Promise<void> {
  if (!isTauri()) return;
  const { exit } = await import("@tauri-apps/plugin-process");
  await exit(0);
}

export function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string") return error;
  return "Something went wrong";
}
