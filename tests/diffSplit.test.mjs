// Run with: npm run test:ui
// Side-by-side layout of a unified hunk.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pairLines } from "../src/diffSplit.ts";

const ctx = (text, oldNo, newNo) => ({ kind: "ctx", text, oldNo, newNo });
const del = (text, oldNo) => ({ kind: "del", text, oldNo, newNo: null });
const add = (text, newNo) => ({ kind: "add", text, oldNo: null, newNo });

/** Compact picture of the rows: "left|right", blank side as "·". */
function shape(rows) {
  return rows.map((row) => `${row.left?.line.text ?? "·"}|${row.right?.line.text ?? "·"}`);
}

test("context lines sit on both sides", () => {
  const rows = pairLines([ctx("a", 1, 1), ctx("b", 2, 2)]);
  assert.deepEqual(shape(rows), ["a|a", "b|b"]);
});

test("a change block zips deletions against additions", () => {
  const rows = pairLines([ctx("a", 1, 1), del("b", 2), del("c", 3), add("B", 2), ctx("d", 4, 3)]);
  assert.deepEqual(shape(rows), ["a|a", "b|B", "c|·", "d|d"]);
});

test("pure additions and deletions leave the other side blank", () => {
  assert.deepEqual(shape(pairLines([add("x", 1), add("y", 2)])), ["·|x", "·|y"]);
  assert.deepEqual(shape(pairLines([del("x", 1)])), ["x|·"]);
});

test("a deletion after additions starts a new block", () => {
  const rows = pairLines([del("a", 1), add("A", 1), del("b", 2), add("B", 2), add("C", 3)]);
  assert.deepEqual(shape(rows), ["a|A", "b|B", "·|C"]);
});

test("each side keeps its hunk line index for line staging", () => {
  const rows = pairLines([ctx("a", 1, 1), del("b", 2), add("B", 2)]);
  assert.equal(rows[1].left.index, 1);
  assert.equal(rows[1].right.index, 2);
});

test("every unified line appears exactly once per side it belongs to", () => {
  const lines = [ctx("a", 1, 1), del("b", 2), add("B", 2), add("C", 3), ctx("d", 3, 4), del("e", 4)];
  const rows = pairLines(lines);
  const left = rows.flatMap((row) => (row.left ? [row.left.index] : []));
  const right = rows.flatMap((row) => (row.right ? [row.right.index] : []));
  assert.deepEqual(left, [0, 1, 4, 5]);
  assert.deepEqual(right, [0, 2, 3, 4]);
});
