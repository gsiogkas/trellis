import { createMemo, createSignal, For, Show } from "solid-js";
import { rpc } from "../api";
import { relativeTime } from "../format";
import { runOp, selectCommit, setState, state } from "../store";
import type { BlameLine, DiffFile, DiffHunk, DiffLine } from "../types";

type FlatRow =
  | { kind: "file"; file: DiffFile; height: number }
  | { kind: "hunk"; file: DiffFile; hunk: DiffHunk; index: number; height: number }
  | { kind: "line"; line: DiffLine; height: number };

export function DiffPane() {
  const [scrollTop, setScrollTop] = createSignal(0);
  const [viewHeight, setViewHeight] = createSignal(400);

  const flat = createMemo(() => {
    const rows: FlatRow[] = [];
    for (const file of state.diff?.files ?? []) {
      rows.push({ kind: "file", file, height: 32 });
      if (file.binary) continue;
      file.hunks.forEach((hunk, index) => {
        rows.push({ kind: "hunk", file, hunk, index, height: 28 });
        for (const line of hunk.lines) rows.push({ kind: "line", line, height: 20 });
      });
    }
    return rows;
  });
  const offsets = createMemo(() => {
    let y = 0;
    return flat().map((row) => {
      const top = y;
      y += row.height;
      return top;
    });
  });
  const total = createMemo(() => {
    const rows = flat();
    const tops = offsets();
    if (!rows.length) return 0;
    return tops[tops.length - 1] + rows[rows.length - 1].height;
  });
  const virtual = () => flat().length > 500;
  const range = createMemo(() => {
    if (!virtual()) return [0, flat().length] as const;
    const tops = offsets();
    const from = scrollTop();
    const to = from + viewHeight();
    let start = 0;
    while (start < tops.length && tops[start] + flat()[start].height < from - 200) start += 1;
    let end = start;
    while (end < tops.length && tops[end] < to + 400) end += 1;
    return [start, end] as const;
  });
  const visible = () => flat().slice(range()[0], range()[1]);
  const offset = () => (virtual() ? offsets()[range()[0]] ?? 0 : 0);

  const blameVirtual = () => (state.blame?.lines.length ?? 0) > 500;
  const blameRange = createMemo(() => {
    const count = state.blame?.lines.length ?? 0;
    if (!blameVirtual()) return [0, count] as const;
    const start = Math.max(0, Math.floor(scrollTop() / 20) - 10);
    const end = Math.min(count, start + Math.ceil(viewHeight() / 20) + 20);
    return [start, end] as const;
  });

  return (
    <section class="diff-pane">
      <header class="diff-toolbar">
        <strong>{state.selectedPath ?? "Diff"}</strong>
        <Show when={state.selectedPath}>
          <div class="segmented">
            <button type="button" aria-pressed={!state.showBlame} onClick={() => setState("showBlame", false)}>
              Diff
            </button>
            <button type="button" aria-pressed={state.showBlame} onClick={() => setState("showBlame", true)}>
              Blame
            </button>
          </div>
        </Show>
        <Show when={!state.showBlame && state.selectedCommit === null && state.selectedPath && fileHasBoth()}>
          <div class="segmented">
            <button type="button" aria-pressed={!state.diffStaged} onClick={() => setDiffSide(false)}>
              Unstaged
            </button>
            <button type="button" aria-pressed={state.diffStaged} onClick={() => setDiffSide(true)}>
              Staged
            </button>
          </div>
        </Show>
        <Show when={state.diff?.truncated || state.blame?.truncated}>
          <span class="hint">Output truncated for speed.</span>
        </Show>
        <Show when={state.diffLoading || state.blameLoading}>
          <span class="hint">Loading…</span>
        </Show>
      </header>
      <Show
        when={state.selectedPath}
        fallback={<p class="empty-copy">Select a commit or a changed file to read the diff.</p>}
      >
        <Show
          when={state.showBlame}
          fallback={
            <Show when={state.diff} fallback={<p class="empty-copy">No diff for this selection.</p>}>
              <div
                class="diff-scroll"
                ref={(element) => queueMicrotask(() => setViewHeight(element.clientHeight))}
                onScroll={(event) => {
                  const element = event.currentTarget;
                  setScrollTop(element.scrollTop);
                  setViewHeight(element.clientHeight);
                }}
              >
                <div style={{ height: virtual() ? `${total()}px` : "auto", position: "relative" }}>
                  <div style={{ transform: virtual() ? `translateY(${offset()}px)` : "none" }}>
                    <For each={visible()}>{(row) => <DiffRow row={row} />}</For>
                  </div>
                </div>
              </div>
            </Show>
          }
        >
          <Show when={state.blame} fallback={<p class="empty-copy">No blame for this file.</p>}>
            <div
              class="diff-scroll blame-scroll"
              ref={(element) => queueMicrotask(() => setViewHeight(element.clientHeight))}
              onScroll={(event) => {
                const element = event.currentTarget;
                setScrollTop(element.scrollTop);
                setViewHeight(element.clientHeight);
              }}
            >
              <div
                style={{
                  height: blameVirtual() ? `${(state.blame?.lines.length ?? 0) * 20}px` : "auto",
                  position: "relative",
                }}
              >
                <div style={{ transform: blameVirtual() ? `translateY(${blameRange()[0] * 20}px)` : "none" }}>
                  <For each={(state.blame?.lines ?? []).slice(blameRange()[0], blameRange()[1])}>
                    {(line) => <BlameRow line={line} />}
                  </For>
                </div>
              </div>
            </div>
          </Show>
        </Show>
      </Show>
    </section>
  );
}

function fileHasBoth() {
  const file = state.status?.files.find((item) => item.path === state.selectedPath);
  return !!file && file.staged && file.unstaged;
}

function setDiffSide(staged: boolean) {
  setState("diffStaged", staged);
}

function BlameRow(props: { line: BlameLine }) {
  return (
    <button
      class="blame-line"
      type="button"
      title={`${props.line.subject}\n${props.line.hash}`}
      onClick={() => void selectCommit(props.line.hash)}
    >
      <span class="blame-meta">
        <em>{props.line.short}</em>
        <span>{props.line.author}</span>
        <span>{relativeTime(props.line.at)}</span>
      </span>
      <span class="blame-no">{props.line.line}</span>
      <code>{props.line.text}</code>
    </button>
  );
}

function DiffRow(props: { row: FlatRow }) {
  const row = props.row;
  if (row.kind === "line") {
    const prefix = row.line.kind === "add" ? "+" : row.line.kind === "del" ? "−" : " ";
    return (
      <div class={"diff-line " + row.line.kind}>
        <span>{row.line.oldNo ?? ""}</span>
        <span>{row.line.newNo ?? ""}</span>
        <code>
          {prefix}
          {row.line.text}
        </code>
      </div>
    );
  }
  if (row.kind === "hunk") {
    return (
      <div class="diff-hunk">
        <code>{row.hunk.header}</code>
        <Show when={state.selectedCommit === null}>
          <button
            class="mini"
            type="button"
            onClick={() => {
              if (!state.repo || !state.selectedPath) return;
              const index = row.index;
              const staged = state.diffStaged;
              const path = state.selectedPath;
              void runOp(staged ? "Unstaging hunk" : "Staging hunk", () =>
                rpc("stageHunk", { repo: state.repo, path, hunkIndex: index, staged }),
              );
            }}
          >
            {state.diffStaged ? "Unstage hunk" : "Stage hunk"}
          </button>
        </Show>
      </div>
    );
  }
  return (
    <div class="diff-file">
      <span>{row.file.path}</span>
      <Show when={row.file.binary} fallback={<em>+{row.file.additions} −{row.file.deletions}</em>}>
        <em>Binary file</em>
      </Show>
    </div>
  );
}
