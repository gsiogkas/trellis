import type { DiffLine } from "./types";

/** One side of a side-by-side row: the line and its index in the hunk (for line staging). */
export interface SplitSide {
  line: DiffLine;
  index: number;
}

/** A side-by-side row. `null` leaves that side blank. */
export interface SplitRow {
  left: SplitSide | null;
  right: SplitSide | null;
}

/**
 * Lay a hunk's unified lines out as old (left) / new (right) rows.
 *
 * Context lines appear on both sides. A run of deletions followed by a run of
 * additions is a change block: its lines are zipped row by row, and the longer
 * side runs on against blanks. Meta lines (`\ No newline…`) stay on the side of
 * the line they annotate.
 */
export function pairLines(lines: DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let dels: SplitSide[] = [];
  let adds: SplitSide[] = [];
  const flush = () => {
    const count = Math.max(dels.length, adds.length);
    for (let i = 0; i < count; i += 1) rows.push({ left: dels[i] ?? null, right: adds[i] ?? null });
    dels = [];
    adds = [];
  };
  lines.forEach((line, index) => {
    const side = { line, index };
    if (line.kind === "del") {
      // A deletion after additions starts a new change block.
      if (adds.length) flush();
      dels.push(side);
    } else if (line.kind === "add") {
      adds.push(side);
    } else if (line.kind === "meta") {
      if (adds.length) adds.push(side);
      else if (dels.length) dels.push(side);
      else rows.push({ left: side, right: side });
    } else {
      flush();
      rows.push({ left: side, right: side });
    }
  });
  flush();
  return rows;
}
