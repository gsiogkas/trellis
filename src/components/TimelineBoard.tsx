import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { rpc } from "../api";
import { relativeTime } from "../format";
import {
  ask,
  loadMore,
  runOp,
  selectCommit,
  selectPath,
  setCenterMode,
  setDialog,
  state,
  toast,
} from "../store";
import type { CommitRow } from "../types";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";

const LANE_COLORS = ["#3fbf7f", "#e0b15a", "#7eb6ff", "#d59bff", "#f07178", "#5ec8c5", "#d6c85a", "#9aa6b2"];
const ROW = 108;

export function TimelineBoard() {
  const [scrollTop, setScrollTop] = createSignal(0);
  const [viewHeight, setViewHeight] = createSignal(480);
  const [menu, setMenu] = createSignal<{ x: number; y: number; commit: CommitRow } | null>(null);
  const [entered, setEntered] = createSignal(false);
  let scroller: HTMLDivElement | undefined;
  let loadingMore = false;

  const commits = () => state.commits;
  const start = () => Math.max(0, Math.floor(scrollTop() / ROW) - 4);
  const end = () => Math.min(commits().length, start() + Math.ceil(viewHeight() / ROW) + 10);
  const maxLanes = createMemo(() =>
    Math.max(1, ...commits().slice(0, 400).map((c) => c.graph?.columns ?? 1)),
  );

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
          <p class="hint">Scroll the river · click a card · right-click for actions · open Diff for file detail</p>
        </div>
        <div class="timeline-legend">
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
        <div class="timeline-track" style={{ height: `${commits().length * ROW}px` }}>
          <div class="timeline-window" style={{ transform: `translateY(${start() * ROW}px)` }}>
            <For each={commits().slice(start(), end())}>
              {(commit, index) => {
                const absolute = () => start() + index();
                const selected = () => state.selectedCommit === commit.hash;
                const accent = () => LANE_COLORS[(commit.graph?.color ?? 0) % LANE_COLORS.length];
                return (
                  <article
                    class="timeline-card"
                    classList={{ selected: selected(), head: commit.refs.some((r) => r.kind === "head") }}
                    style={{
                      "--accent": accent(),
                      "--delay": `${(absolute() % 12) * 28}ms`,
                      height: `${ROW - 12}px`,
                    }}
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
  const height = ROW - 12;
  const mid = height / 2;
  const cols = () => Math.max(props.lanes, props.row?.columns ?? 1, (props.row?.lane ?? 0) + 1);
  const x = (lane: number) => 10 + lane * laneWidth + laneWidth / 2;
  const color = (index: number) => LANE_COLORS[Math.abs(index) % LANE_COLORS.length];
  const width = () => 10 + cols() * laneWidth + 10;

  return (
    <svg class="timeline-rail" width={width()} height={height} aria-hidden="true">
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
                  y2={mid}
                  stroke={color(top() as number)}
                  stroke-width="2.4"
                  stroke-linecap="round"
                />
              </Show>
              <Show when={bottom() != null}>
                <line
                  x1={x(lane)}
                  y1={mid}
                  x2={x(lane)}
                  y2={height}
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
            d={`M ${x(fork.from)} ${mid} C ${x(fork.from)} ${mid + 18}, ${x(fork.to)} ${mid + 16}, ${x(fork.to)} ${height}`}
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
        cy={mid}
        r="6"
        fill={color(props.row?.color ?? 0)}
      />
    </svg>
  );
}
