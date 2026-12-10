import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { rpc } from "../api";
import { relativeTime } from "../format";
import { highlightCode, languageFromPath } from "../highlight";
import { pairLines, type SplitSide } from "../diffSplit";
import {
  isImagePath,
  openEditor,
  openTerminal,
  openTimeline,
  runOp,
  selectCommit,
  setCenterMode,
  setDiffSplit,
  setState,
  state,
} from "../store";
import type { BlameLine, DiffFile, DiffHunk, DiffLine, ImageBlob } from "../types";
import { EditorForm } from "./Editor";
import { TerminalPanel } from "./Terminal";
import { TimelineBoard } from "./TimelineBoard";

type FlatRow =
  | { kind: "file"; file: DiffFile; height: number }
  | { kind: "hunk"; file: DiffFile; hunk: DiffHunk; index: number; height: number }
  | { kind: "line"; line: DiffLine; hunkIndex: number; lineIndex: number; height: number }
  | { kind: "pair"; left: SplitSide | null; right: SplitSide | null; hunkIndex: number; height: number };

export function DiffPane() {
  const [scrollTop, setScrollTop] = createSignal(0);
  const [viewHeight, setViewHeight] = createSignal(400);
  const [selected, setSelected] = createSignal<Record<string, true>>({});

  // Drop line picks when the diff context changes so Stage/Unstage actions deactivate.
  createEffect(() => {
    state.selectedPath;
    state.selectedCommit;
    state.diffStaged;
    state.diffNonce;
    state.compareBase;
    state.compareTip;
    setSelected({});
  });

  const flat = createMemo(() => {
    const rows: FlatRow[] = [];
    for (const file of state.diff?.files ?? []) {
      rows.push({ kind: "file", file, height: 28 });
      if (file.binary) continue;
      file.hunks.forEach((hunk, index) => {
        rows.push({ kind: "hunk", file, hunk, index, height: 24 });
        if (state.diffSplit) {
          for (const pair of pairLines(hunk.lines)) {
            rows.push({ kind: "pair", left: pair.left, right: pair.right, hunkIndex: index, height: 18 });
          }
          return;
        }
        hunk.lines.forEach((line, lineIndex) => {
          rows.push({ kind: "line", line, hunkIndex: index, lineIndex, height: 18 });
        });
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
    const start = Math.max(0, Math.floor(scrollTop() / 18) - 10);
    const end = Math.min(count, start + Math.ceil(viewHeight() / 18) + 20);
    return [start, end] as const;
  });

  const selectedCount = () => Object.keys(selected()).length;
  const selectionForHunk = (hunkIndex: number) =>
    Object.keys(selected())
      .filter((key) => key.startsWith(`${hunkIndex}:`))
      .map((key) => Number(key.split(":")[1]))
      .filter((value) => Number.isFinite(value));

  const mode = () => state.centerMode;

  return (
    <section class="diff-pane">
      <header class="diff-toolbar">
        <strong>
          {mode() === "terminal"
            ? "Terminal"
            : mode() === "timeline"
              ? "Timeline"
              : mode() === "edit"
                ? state.selectedPath ?? "Edit"
                : mode() === "blame"
                  ? state.selectedPath ?? "Blame"
                  : (state.selectedPath ?? "Diff")}
        </strong>
        <div class="segmented">
          <button type="button" aria-pressed={mode() === "timeline"} onClick={() => openTimeline()}>
            Timeline
          </button>
          <button type="button" aria-pressed={mode() === "diff"} onClick={() => setCenterMode("diff")}>
            Diff
          </button>
          <button
            type="button"
            aria-pressed={mode() === "blame"}
            disabled={!state.selectedPath}
            onClick={() => setCenterMode("blame")}
          >
            Blame
          </button>
          <button
            type="button"
            aria-pressed={mode() === "edit"}
            disabled={!state.selectedPath || (!!state.selectedPath && isImagePath(state.selectedPath))}
            onClick={() => openEditor(state.selectedPath ?? undefined)}
          >
            Edit
          </button>
          <button type="button" aria-pressed={mode() === "terminal"} onClick={() => openTerminal()}>
            Terminal
          </button>
        </div>
        <Show when={mode() === "diff" && state.selectedCommit === null && state.selectedPath && fileHasBoth()}>
          <div class="segmented">
            <button type="button" aria-pressed={!state.diffStaged} onClick={() => setDiffSide(false)}>
              Unstaged
            </button>
            <button type="button" aria-pressed={state.diffStaged} onClick={() => setDiffSide(true)}>
              Staged
            </button>
          </div>
        </Show>
        <Show when={mode() === "diff" && state.selectedPath && !isImagePath(state.selectedPath)}>
          <button
            class="mini"
            type="button"
            aria-pressed={state.diffWholeFile}
            title="Show whole-file tinted view instead of hunks"
            onClick={() => setState("diffWholeFile", !state.diffWholeFile)}
          >
            {state.diffWholeFile ? "Hunks" : "Whole file"}
          </button>
          <div class="segmented" role="group" aria-label="Diff layout">
            <button type="button" aria-pressed={!state.diffSplit} onClick={() => setDiffSplit(false)}>
              Unified
            </button>
            <button type="button" aria-pressed={state.diffSplit} onClick={() => setDiffSplit(true)}>
              Split
            </button>
          </div>
        </Show>
        <Show when={mode() === "diff" && state.selectedCommit === null && selectedCount() > 0}>
          <button
            class="mini"
            type="button"
            onClick={() => {
              if (!state.repo || !state.selectedPath) return;
              const byHunk = new Map<number, number[]>();
              for (const key of Object.keys(selected())) {
                const [hunk, line] = key.split(":").map(Number);
                if (!byHunk.has(hunk)) byHunk.set(hunk, []);
                byHunk.get(hunk)!.push(line);
              }
              const path = state.selectedPath;
              const staged = state.diffStaged;
              void runOp(staged ? "Unstaging lines" : "Staging lines", async () => {
                for (const [hunkIndex, lineIndices] of byHunk) {
                  await rpc("stageLines", {
                    repo: state.repo,
                    path,
                    hunkIndex,
                    lineIndices,
                    staged,
                  });
                }
              }).then(() => setSelected({}));
            }}
          >
            {state.diffStaged ? `Unstage ${selectedCount()} lines` : `Stage ${selectedCount()} lines`}
          </button>
          <button class="mini" type="button" onClick={() => setSelected({})}>
            Clear
          </button>
        </Show>
        <Show when={state.diff?.truncated || state.blame?.truncated || state.imageDiff?.before?.truncated || state.imageDiff?.after?.truncated}>
          <span class="hint">Output truncated for speed.</span>
        </Show>
        <Show when={(mode() === "diff" || mode() === "blame") && (state.diffLoading || state.blameLoading || state.imageDiffLoading)}>
          <span class="hint">Loading…</span>
        </Show>
      </header>

      <Show when={mode() === "timeline"}>
        <TimelineBoard />
      </Show>
      <Show when={mode() === "terminal"}>
        <TerminalPanel />
      </Show>
      <Show when={mode() === "edit"}>
        <EditorForm path={state.selectedPath ?? undefined} framed />
      </Show>
      <Show when={mode() === "blame"}>
        <Show when={state.selectedPath} fallback={<p class="empty-copy">Select a file to blame.</p>}>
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
                  height: blameVirtual() ? `${(state.blame?.lines.length ?? 0) * 18}px` : "auto",
                  position: "relative",
                }}
              >
                <div style={{ transform: blameVirtual() ? `translateY(${blameRange()[0] * 18}px)` : "none" }}>
                  <For each={(state.blame?.lines ?? []).slice(blameRange()[0], blameRange()[1])}>
                    {(line) => <BlameRow line={line} />}
                  </For>
                </div>
              </div>
            </div>
          </Show>
        </Show>
      </Show>
      <Show when={mode() === "diff"}>
        <Show when={state.selectedPath} fallback={<p class="empty-copy">Select a commit or a changed file to read the diff.</p>}>
          <Show
            when={isImagePath(state.selectedPath!) && state.imageDiff}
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
                      <For each={visible()}>
                        {(row) => (
                          <DiffRow
                            row={row}
                            selected={selected()}
                            onToggle={(hunkIndex, lineIndex) => {
                              const key = `${hunkIndex}:${lineIndex}`;
                              setSelected((prev) => {
                                const next = { ...prev };
                                if (next[key]) delete next[key];
                                else next[key] = true;
                                return next;
                              });
                            }}
                            selectionForHunk={selectionForHunk}
                            clearSelection={() => setSelected({})}
                          />
                        )}
                      </For>
                    </div>
                  </div>
                </div>
              </Show>
            }
          >
            <ImageDiffView />
          </Show>
        </Show>
      </Show>
    </section>
  );
}

function ImageDiffView() {
  const view = () => state.imageDiff;
  return (
    <div class="image-diff">
      <Show when={view()?.before || view()?.after} fallback={<p class="empty-copy">No image preview.</p>}>
        <div class="image-diff-grid">
          <ImagePane blob={view()?.before ?? null} empty="Removed or missing" />
          <ImagePane blob={view()?.after ?? null} empty="Added or missing" />
        </div>
      </Show>
    </div>
  );
}

function ImagePane(props: { blob: ImageBlob | null; empty: string }) {
  return (
    <figure class="image-pane">
      <figcaption>
        {props.blob?.label ?? "—"}
        <Show when={props.blob}>
          {(blob) => (
            <span>
              {blob().size} bytes
              {blob().truncated ? " · too large" : ""}
            </span>
          )}
        </Show>
      </figcaption>
      <div class="image-frame">
        <Show
          when={props.blob && props.blob.base64 && !props.blob.truncated}
          fallback={<p class="hint">{props.blob?.truncated ? "Image is larger than 8 MB." : props.empty}</p>}
        >
          <img src={`data:${props.blob!.mime};base64,${props.blob!.base64}`} alt={props.blob?.label ?? ""} />
        </Show>
      </div>
    </figure>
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
  const stripe = () => {
    let hash = 0;
    for (const ch of props.line.hash.slice(0, 8)) hash = (hash * 33 + ch.charCodeAt(0)) >>> 0;
    return hash % 2 === 0;
  };
  return (
    <button
      class="blame-line"
      classList={{ stripe: stripe() }}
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

function DiffRow(props: {
  row: FlatRow;
  selected: Record<string, true>;
  onToggle: (hunkIndex: number, lineIndex: number) => void;
  selectionForHunk: (hunkIndex: number) => number[];
  clearSelection: () => void;
}) {
  const row = props.row;
  if (row.kind === "pair") {
    return (
      <div class="diff-pair">
        <SplitHalf side={row.left} hunkIndex={row.hunkIndex} which="old" selected={props.selected} onToggle={props.onToggle} />
        <SplitHalf side={row.right} hunkIndex={row.hunkIndex} which="new" selected={props.selected} onToggle={props.onToggle} />
      </div>
    );
  }
  if (row.kind === "line") {
    const prefix = row.line.kind === "add" ? "+" : row.line.kind === "del" ? "−" : " ";
    const selectable = state.selectedCommit === null && (row.line.kind === "add" || row.line.kind === "del");
    const key = `${row.hunkIndex}:${row.lineIndex}`;
    const isSelected = !!props.selected[key];
    const lang = languageFromPath(state.selectedPath ?? "");
    const colored = highlightCode(row.line.text, lang);
    return (
      <button
        class={"diff-line " + row.line.kind}
        classList={{ selected: isSelected, pickable: selectable, whole: state.diffWholeFile && row.line.kind === "ctx" }}
        type="button"
        disabled={!selectable}
        onClick={() => {
          if (selectable) props.onToggle(row.hunkIndex, row.lineIndex);
        }}
      >
        <span>{row.line.oldNo ?? ""}</span>
        <span>{row.line.newNo ?? ""}</span>
        <code>
          <span class="diff-prefix">{prefix}</span>
          <span innerHTML={colored} />
        </code>
      </button>
    );
  }
  if (row.kind === "hunk" && state.diffWholeFile) {
    return <div class="diff-hunk muted" aria-hidden="true" />;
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
              const lines = props.selectionForHunk(index);
              if (lines.length > 0) {
                void runOp(staged ? "Unstaging lines" : "Staging lines", () =>
                  rpc("stageLines", { repo: state.repo, path, hunkIndex: index, lineIndices: lines, staged }),
                ).then(() => props.clearSelection());
                return;
              }
              void runOp(staged ? "Unstaging hunk" : "Staging hunk", () =>
                rpc("stageHunk", { repo: state.repo, path, hunkIndex: index, staged }),
              );
            }}
          >
            {props.selectionForHunk(row.index).length > 0
              ? state.diffStaged
                ? "Unstage lines"
                : "Stage lines"
              : state.diffStaged
                ? "Unstage hunk"
                : "Stage hunk"}
          </button>
        </Show>
      </div>
    );
  }
  return (
    <div class="diff-file">
      <span>{row.file.path}</span>
      <Show
        when={row.file.binary}
        fallback={<em>+{row.file.additions} −{row.file.deletions}</em>}
      >
        <em>
          Binary / LFS — open Edit or the system folder for a full preview
        </em>
      </Show>
    </div>
  );
}

/** One side of a split-diff row. Additions and deletions stay pickable for line staging. */
function SplitHalf(props: {
  side: SplitSide | null;
  hunkIndex: number;
  which: "old" | "new";
  selected: Record<string, true>;
  onToggle: (hunkIndex: number, lineIndex: number) => void;
}) {
  const side = props.side;
  if (!side) return <div class="diff-half blank" aria-hidden="true" />;
  const line = side.line;
  const selectable = state.selectedCommit === null && (line.kind === "add" || line.kind === "del");
  const key = `${props.hunkIndex}:${side.index}`;
  const number = props.which === "old" ? line.oldNo : line.newNo;
  const colored = highlightCode(line.text, languageFromPath(state.selectedPath ?? ""));
  return (
    <button
      class={"diff-line diff-half " + line.kind}
      classList={{ selected: !!props.selected[key], pickable: selectable, whole: state.diffWholeFile && line.kind === "ctx" }}
      type="button"
      disabled={!selectable}
      title={line.text}
      onClick={() => {
        if (selectable) props.onToggle(props.hunkIndex, side.index);
      }}
    >
      <span>{number ?? ""}</span>
      <code>
        <span innerHTML={colored} />
      </code>
    </button>
  );
}
