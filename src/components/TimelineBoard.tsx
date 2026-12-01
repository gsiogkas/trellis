import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { rpc } from "../api";
import { relativeTime } from "../format";
import {
  ask,
  loadMore,
  runOp,
  selectCommit,
  selectPath,
  selectWorkingCopy,
  setCenterMode,
  setDialog,
  setState,
  setWorkspaceMode,
  state,
  toast,
} from "../store";
import type { CommitRow } from "../types";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import { timelineRowH } from "../uiScale";

const LANE_COLORS = ["#3fbf7f", "#e0b15a", "#7eb6ff", "#d59bff", "#f07178", "#5ec8c5", "#d6c85a", "#9aa6b2"];

function refMatches(commit: CommitRow, name: string | null): boolean {
  if (!name) return false;
  const needle = name.toLowerCase();
  return commit.refs.some((chip) => {
    const n = chip.name.toLowerCase();
    return n === needle || n.endsWith(`/${needle}`) || n === `head -> ${needle}`;
  });
}

type DragPayload =
  | { kind: "commit"; hash: string; short: string; subject: string }
  | { kind: "branch"; name: string };

export function TimelineBoard() {
  const [scrollTop, setScrollTop] = createSignal(0);
  const [viewHeight, setViewHeight] = createSignal(480);
  const [menu, setMenu] = createSignal<{ x: number; y: number; commit: CommitRow } | null>(null);
  const [entered, setEntered] = createSignal(false);
  const [dragging, setDragging] = createSignal(false);
  const [dropTarget, setDropTarget] = createSignal<string | null>(null);
  let scroller: HTMLDivElement | undefined;
  let loadingMore = false;
  let dragPayload: DragPayload | null = null;

  const commits = () => state.commits;
  const wipCount = () => state.status?.files.length ?? 0;
  const hasWip = () => wipCount() > 0;
  const rowH = () => timelineRowH();
  const wipOffset = () => (hasWip() ? rowH() : 0);
  const start = () => Math.max(0, Math.floor(Math.max(0, scrollTop() - wipOffset()) / rowH()) - 4);
  const end = () => Math.min(commits().length, start() + Math.ceil(viewHeight() / rowH()) + 10);
  const maxLanes = createMemo(() =>
    Math.max(1, ...commits().slice(0, 400).map((c) => c.graph?.columns ?? 1)),
  );
  const highlight = () => state.highlightRef;

  onMount(() => {
    const el = scroller;
    if (!el) return;
    const observer = new ResizeObserver(() => setViewHeight(el.clientHeight));
    observer.observe(el);
    const timer = window.setTimeout(() => setEntered(true), 30);
    onCleanup(() => {
      observer.disconnect();
      window.clearTimeout(timer);
    });
  });

  function headCommit() {
    return commits().find((c) => c.refs.some((r) => r.kind === "head")) ?? commits()[0] ?? null;
  }

  function beginDrag(event: DragEvent, payload: DragPayload) {
    dragPayload = payload;
    setDragging(true);
    event.dataTransfer?.setData("application/x-trellis-drag", JSON.stringify(payload));
    event.dataTransfer!.effectAllowed = "copyMove";
  }

  function endDrag() {
    dragPayload = null;
    setDragging(false);
    setDropTarget(null);
  }

  function onDropCommit(event: DragEvent, target: CommitRow) {
    event.preventDefault();
    const raw = event.dataTransfer?.getData("application/x-trellis-drag");
    let payload = dragPayload;
    if (!payload && raw) {
      try {
        payload = JSON.parse(raw) as DragPayload;
      } catch {
        payload = null;
      }
    }
    endDrag();
    if (!payload || !state.repo) return;
    const alt = event.altKey;
    const targetIsHead = target.refs.some((r) => r.kind === "head");
    const head = headCommit();

    if (payload.kind === "branch") {
      const branch = payload.name;
      if (alt) {
        setDialog({ type: "rebase", onto: branch });
        return;
      }
      const before = state.summary?.head;
      ask({
        title: `Merge ${branch}?`,
        body: targetIsHead
          ? `Merges ${branch} into the current branch.`
          : `Merge always applies onto HEAD (current branch), not the drop target.`,
        label: "Merge",
        run: () =>
          runOp(
            "Merging",
            () => rpc("merge", { repo: state.repo, rev: branch, ffOnly: false }),
            before
              ? {
                  label: `Merge ${branch}`,
                  undo: () => rpc("resetTo", { repo: state.repo, rev: before, mode: "hard" }),
                }
              : undefined,
          ),
      });
      return;
    }

    const source = payload;
    if (source.hash === target.hash) return;

    // Drop HEAD onto its parent → squash last two commits.
    if (head && source.hash === head.hash && target.hash === commits()[1]?.hash) {
      const before = state.summary?.head;
      ask({
        title: "Squash into previous commit?",
        body: "Soft-resets the tip and amends it into the previous commit.",
        label: "Squash",
        run: () =>
          runOp(
            "Squashing",
            () => rpc("squashLast", { repo: state.repo }),
            before
              ? {
                  label: "Squash",
                  undo: () => rpc("resetTo", { repo: state.repo, rev: before, mode: "hard" }),
                }
              : undefined,
          ),
      });
      return;
    }

    if (alt) {
      setDialog({ type: "rebase", onto: target.hash });
      return;
    }

    if (event.shiftKey) {
      void selectCommit(source.hash).then(() => setDialog({ type: "branch" }));
      return;
    }

    const before = state.summary?.head;
    ask({
      title: "Cherry-pick onto current branch?",
      body: `${source.short} — ${source.subject}`,
      label: "Cherry-pick",
      run: () =>
        runOp(
          "Cherry-picking",
          () => rpc("cherryPick", { repo: state.repo, rev: source.hash }),
          before
            ? {
                label: "Cherry-pick",
                undo: () => rpc("resetTo", { repo: state.repo, rev: before, mode: "hard" }),
              }
            : undefined,
        ),
    });
  }

  function menuItems(commit: CommitRow): ContextMenuItem[] {
    return [
      {
        id: "diff",
        label: "Open files / diff",
        run: () => {
          void selectCommit(commit.hash).then(() => setCenterMode("diff"));
        },
      },
      {
        id: "copy",
        label: "Copy hash",
        run: () => {
          void navigator.clipboard.writeText(commit.hash).then(
            () => toast("Hash copied"),
            () => toast("Could not copy hash", "error"),
          );
        },
      },
      { id: "sep1", label: "", separator: true },
      {
        id: "cherry",
        label: "Cherry-pick…",
        run: () =>
          ask({
            title: "Cherry-pick this commit?",
            body: `${commit.short} — ${commit.subject}`,
            label: "Cherry-pick",
            run: () => runOp("Cherry-picking", () => rpc("cherryPick", { repo: state.repo, rev: commit.hash })),
          }),
      },
      {
        id: "checkout",
        label: "Check out…",
        run: () =>
          ask({
            title: "Check out this commit?",
            body: "HEAD becomes detached.",
            label: "Check out",
            run: () => runOp("Checking out", () => rpc("detach", { repo: state.repo, rev: commit.hash })),
          }),
      },
      {
        id: "branch",
        label: "New branch here…",
        run: () => {
          void selectCommit(commit.hash);
          setDialog({ type: "branch" });
        },
      },
      {
        id: "rebase",
        label: "Rebase onto…",
        run: () => setDialog({ type: "rebase", onto: commit.hash }),
      },
    ];
  }

  return (
    <div class="timeline" classList={{ entered: entered() }}>
      <div class="timeline-ambient" aria-hidden="true" />
      <header class="timeline-hero">
        <div>
          <p class="timeline-kicker">History canvas</p>
          <h2>
            {state.logAll ? "All refs" : "This branch"}
            <span class="timeline-count">{commits().length} commits</span>
          </h2>
          <p class="hint">
            Drag a commit to cherry-pick · Alt-drop to rebase · Shift-drop for new branch · drag a branch chip to merge ·
            drop tip on parent to squash
          </p>
        </div>
        <div class="timeline-legend">
          <Show when={state.ghostBranch}>
            {(name) => <span class="timeline-ghost-chip">On {name()}</span>}
          </Show>
          <Show when={highlight()}>
            {(name) => <span class="timeline-focus-chip">Focus · {name()}</span>}
          </Show>
          <For each={Array.from({ length: Math.min(maxLanes(), 6) }, (_, i) => i)}>
            {(lane) => (
              <span class="timeline-lane-chip" style={{ "--lane": LANE_COLORS[lane % LANE_COLORS.length] }}>
                Lane {lane + 1}
              </span>
            )}
          </For>
        </div>
      </header>

      <div
        class="timeline-scroll"
        ref={scroller}
        onScroll={(event) => {
          const el = event.currentTarget;
          setScrollTop(el.scrollTop);
          setViewHeight(el.clientHeight);
          if (el.scrollTop + el.clientHeight > el.scrollHeight - 160 && !loadingMore) {
            loadingMore = true;
            void loadMore().finally(() => {
              loadingMore = false;
            });
          }
        }}
      >
        <aside class="timeline-columns" aria-label="Branch columns">
          <For
            each={[
              ...new Map(
                commits()
                  .flatMap((commit) =>
                    commit.refs.filter((chip) => chip.kind === "branch" || chip.kind === "head" || chip.kind === "remote"),
                  )
                  .map((chip) => [chip.name, chip] as const),
              ).values(),
            ].slice(0, 12)}
          >
            {(chip) => (
              <button
                type="button"
                class="timeline-column-chip"
                classList={{ focus: highlight() === chip.name, dragging: dragging() }}
                draggable={true}
                onMouseEnter={() => setState("highlightRef", chip.name)}
                onMouseLeave={() => setState("highlightRef", null)}
                onDragStart={(event) => beginDrag(event, { kind: "branch", name: chip.name })}
                onDragEnd={endDrag}
                onClick={() => {
                  const hit = commits().find((commit) => refMatches(commit, chip.name));
                  if (hit) void selectCommit(hit.hash);
                }}
              >
                {chip.name}
              </button>
            )}
          </For>
        </aside>
        <Show when={hasWip()}>
          <article
            class="timeline-card timeline-wip"
            classList={{ selected: state.selectedCommit === null }}
            style={{ "--accent": "var(--wood)", "--delay": "0ms", height: `${rowH() - 12}px` }}
            onClick={() => {
              selectWorkingCopy();
              setWorkspaceMode("work");
              setCenterMode("diff");
            }}
          >
            <div class="timeline-wip-mark" aria-hidden="true" />
            <div class="timeline-avatar timeline-wip-avatar" style={{ "--accent": "var(--wood)" }}>
              <span>WIP</span>
            </div>
            <div class="timeline-copy">
              <strong>Uncommitted changes</strong>
              <div class="timeline-meta">
                <span class="timeline-author">Working copy</span>
                <span>·</span>
                <span>
                  {wipCount()} file{wipCount() === 1 ? "" : "s"}
                </span>
              </div>
              <div class="timeline-refs">
                <em class="wip">dirty</em>
                <Show when={state.summary?.conflicted}>
                  <em class="head">conflicts</em>
                </Show>
              </div>
            </div>
            <div class="timeline-actions" onClick={(event) => event.stopPropagation()}>
              <button
                class="mini ready"
                type="button"
                title="Open Working copy"
                onClick={() => {
                  selectWorkingCopy();
                  setWorkspaceMode("work");
                }}
              >
                Stage & commit
              </button>
            </div>
          </article>
        </Show>
        <div class="timeline-track" style={{ height: `${commits().length * rowH()}px` }}>
          <div class="timeline-window" style={{ transform: `translateY(${start() * rowH()}px)` }}>
            <For each={commits().slice(start(), end())}>
              {(commit, index) => {
                const absolute = () => start() + index();
                const selected = () => state.selectedCommit === commit.hash;
                const accent = () => LANE_COLORS[(commit.graph?.color ?? 0) % LANE_COLORS.length];
                const lit = () => !highlight() || refMatches(commit, highlight());
                const showGhost = () =>
                  !!state.ghostBranch && selected() && !refMatches(commit, state.ghostBranch);
                return (
                  <article
                    class="timeline-card"
                    classList={{
                      selected: selected(),
                      head: commit.refs.some((r) => r.kind === "head"),
                      dim: !!highlight() && !lit(),
                      lit: !!highlight() && lit(),
                      "drop-hover": dropTarget() === commit.hash,
                    }}
                    style={{
                      "--accent": accent(),
                      "--delay": `${(absolute() % 12) * 28}ms`,
                      height: `${rowH() - 12}px`,
                    }}
                    draggable={true}
                    onDragStart={(event) =>
                      beginDrag(event, {
                        kind: "commit",
                        hash: commit.hash,
                        short: commit.short,
                        subject: commit.subject,
                      })
                    }
                    onDragEnd={endDrag}
                    onDragOver={(event) => {
                      event.preventDefault();
                      setDropTarget(commit.hash);
                    }}
                    onDragLeave={() => {
                      if (dropTarget() === commit.hash) setDropTarget(null);
                    }}
                    onDrop={(event) => onDropCommit(event, commit)}
                    onClick={() => void selectCommit(commit.hash)}
                    onDblClick={() => {
                      void selectCommit(commit.hash).then(() => setCenterMode("diff"));
                    }}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      void selectCommit(commit.hash);
                      setMenu({ x: event.clientX, y: event.clientY, commit });
                    }}
                  >
                    <Rail row={commit.graph} lanes={maxLanes()} />
                    <Avatar name={commit.author} email={commit.email} accent={accent()} />
                    <div class="timeline-copy">
                      <strong>{commit.subject || "(no subject)"}</strong>
                      <div class="timeline-meta">
                        <span class="timeline-author">{commit.author}</span>
                        <span>·</span>
                        <span>{relativeTime(commit.at)}</span>
                        <span class="mono">{commit.short}</span>
                      </div>
                      <div class="timeline-refs">
                        <For each={commit.refs.slice(0, 4)}>
                          {(chip) => <em class={chip.kind}>{chip.name}</em>}
                        </For>
                        <For
                          each={state.pullRequests.filter((pr) =>
                            commit.refs.some((chip) => {
                              const name = chip.name.replace(/^head -> /i, "");
                              return name === pr.headRefName || name.endsWith(`/${pr.headRefName}`);
                            }),
                          )}
                        >
                          {(pr) => <em class="pr">PR #{pr.number}</em>}
                        </For>
                        <Show when={showGhost()}>
                          <em class="ghost">{state.ghostBranch}</em>
                        </Show>
                      </div>
                    </div>
                    <div class="timeline-actions" onClick={(event) => event.stopPropagation()}>
                      <button
                        class="mini ready"
                        type="button"
                        title="View files in Diff"
                        onClick={() => void selectCommit(commit.hash).then(() => setCenterMode("diff"))}
                      >
                        Diff
                      </button>
                      <button
                        class="mini"
                        type="button"
                        title="Cherry-pick"
                        onClick={() =>
                          ask({
                            title: "Cherry-pick this commit?",
                            body: `${commit.short} — ${commit.subject}`,
                            label: "Cherry-pick",
                            run: () =>
                              runOp("Cherry-picking", () =>
                                rpc("cherryPick", { repo: state.repo, rev: commit.hash }),
                              ),
                          })
                        }
                      >
                        Cherry-pick
                      </button>
                      <button
                        class="mini"
                        type="button"
                        title="New branch"
                        onClick={() => {
                          void selectCommit(commit.hash);
                          setDialog({ type: "branch" });
                        }}
                      >
                        Branch
                      </button>
                    </div>
                  </article>
                );
              }}
            </For>
          </div>
        </div>
        <Show when={commits().length === 0}>
          <p class="empty-copy">No commits yet.</p>
        </Show>
      </div>

      <Show when={state.selectedCommit && state.commitFiles.length > 0}>
        <footer class="timeline-files">
          <span class="hint">Changed in selection</span>
          <div class="timeline-file-row">
            <For each={state.commitFiles.slice(0, 12)}>
              {(file) => (
                <button
                  type="button"
                  class="timeline-file-chip"
                  classList={{ selected: state.selectedPath === file.path }}
                  onClick={() => {
                    selectPath(file.path, false);
                    setCenterMode("diff");
                  }}
                >
                  <em data-status={file.status}>{file.status}</em>
                  {file.path.split("/").pop()}
                </button>
              )}
            </For>
            <Show when={state.commitFiles.length > 12}>
              <span class="hint">+{state.commitFiles.length - 12} more</span>
            </Show>
          </div>
        </footer>
      </Show>

      <Show when={menu()}>
        {(item) => (
          <ContextMenu
            x={item().x}
            y={item().y}
            items={menuItems(item().commit)}
            onClose={() => setMenu(null)}
          />
        )}
      </Show>
    </div>
  );
}

function Avatar(props: { name: string; email: string; accent: string }) {
  const initials = () => {
    const parts = props.name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  };
  return (
    <div class="timeline-avatar" style={{ "--accent": props.accent }} title={props.email || props.name}>
      <span>{initials()}</span>
    </div>
  );
}

function Rail(props: { row: CommitRow["graph"]; lanes: number }) {
  const laneWidth = 16;
  const height = () => timelineRowH() - 12;
  const mid = () => height() / 2;
  const cols = () => Math.max(props.lanes, props.row?.columns ?? 1, (props.row?.lane ?? 0) + 1);
  const x = (lane: number) => 10 + lane * laneWidth + laneWidth / 2;
  const color = (index: number) => LANE_COLORS[Math.abs(index) % LANE_COLORS.length];
  const width = () => 10 + cols() * laneWidth + 10;

  return (
    <svg class="timeline-rail" width={width()} height={height()} aria-hidden="true">
      <For each={[...Array(cols()).keys()]}>
        {(lane) => {
          const top = () => props.row?.top?.[lane] ?? null;
          const bottom = () => props.row?.bottom?.[lane] ?? null;
          return (
            <>
              <Show when={top() != null}>
                <line
                  x1={x(lane)}
                  y1={0}
                  x2={x(lane)}
                  y2={mid()}
                  stroke={color(top() as number)}
                  stroke-width="2.4"
                  stroke-linecap="round"
                />
              </Show>
              <Show when={bottom() != null}>
                <line
                  x1={x(lane)}
                  y1={mid()}
                  x2={x(lane)}
                  y2={height()}
                  stroke={color(bottom() as number)}
                  stroke-width="2.4"
                  stroke-linecap="round"
                />
              </Show>
            </>
          );
        }}
      </For>
      <For each={props.row?.forks ?? []}>
        {(fork) => (
          <path
            d={`M ${x(fork.from)} ${mid()} C ${x(fork.from)} ${mid() + 18}, ${x(fork.to)} ${mid() + 16}, ${x(fork.to)} ${height()}`}
            fill="none"
            stroke={color(fork.color)}
            stroke-width="2.4"
            stroke-linecap="round"
          />
        )}
      </For>
      <circle
        class="timeline-node"
        cx={x(props.row?.lane ?? 0)}
        cy={mid()}
        r="6"
        fill={color(props.row?.color ?? 0)}
      />
    </svg>
  );
}
