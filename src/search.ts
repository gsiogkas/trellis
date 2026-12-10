import type { SearchMode } from "./types";

/** `log` RPC arguments for a History search in the given mode. */
export function searchArgs(mode: SearchMode, text: string, all: boolean): Record<string, unknown> {
  if (mode === "code") return { limit: 200, all, pickaxe: text };
  // File history follows renames on the branch being viewed (or all refs).
  if (mode === "file") return { limit: 1000, all, path: text.replace(/^\.\//, "") };
  return { limit: 200, all: true, grep: text };
}
