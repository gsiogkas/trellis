import { isTauri } from "./api";

export type UpdateCheckResult =
  | { kind: "unsupported" }
  | { kind: "upToDate" }
  | { kind: "available"; version: string; notes: string | null }
  | { kind: "error"; message: string };

export async function checkForUpdate(): Promise<UpdateCheckResult> {
  if (!isTauri()) return { kind: "unsupported" };
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const update = await check();
    if (!update) return { kind: "upToDate" };
    return {
      kind: "available",
      version: update.version,
      notes: update.body ?? null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { kind: "error", message };
  }
}

export async function installAvailableUpdate(): Promise<{ kind: "ok" } | { kind: "error"; message: string }> {
  if (!isTauri()) return { kind: "error", message: "Updates are only available in the desktop app." };
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const { relaunch } = await import("@tauri-apps/plugin-process");
    const update = await check();
    if (!update) return { kind: "error", message: "No update is available." };
    await update.downloadAndInstall();
    await relaunch();
    return { kind: "ok" };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { kind: "error", message };
  }
}
