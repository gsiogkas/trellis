import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { rpc } from "../api";
import { relativeTime } from "../format";
import {
  ask,
  clearQuery,
  loadMore,
  MAX_LOADED_COMMITS,
  refresh,
  searchHistory,
  selectCommit,
  setSearchMode,
  showFileHistory,
  selectPath,
  selectWorkingCopy,
  setDialog,
  setHistoryDetailRatio,
  setState,
  state,
  toast,
  runOp,
} from "../store";
import type { CommitRow, SearchMode } from "../types";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import { GraphMark } from "./GraphMark";
import { historyRowH } from "../uiScale";

export function History() {
  const [scrollTop, setScrollTop] = createSignal(0);
  const [viewHeight, setViewHeight] = createSignal(320);
  const [menu, setMenu] = createSignal<{ x: number; y: number; commit: CommitRow } | null>(null);
  let scroller: HTMLDivElement | undefined;
  let loadingMore = false;

  const filtering = () =>
    state.searchHits !== null || (state.searchMode === "message" && state.query.trim().length > 0);
  const selected = () => state.commits.find((item) => item.hash === state.selectedCommit);
  const rows = () => {
    if (state.searchHits) return state.searchHits;
    const query = state.query.trim().toLowerCase();
    // Code and file searches only run on Enter; until then keep the full graph.
    if (!query || state.searchMode !== "message") return state.commits;
    return state.commits.filter(
      (commit) =>
        commit.subject.toLowerCase().includes(query) ||
        commit.author.toLowerCase().includes(query) ||
        commit.short.startsWith(query) ||
        commit.hash.startsWith(query),
    );
  };
  // Pages are laid out separately; draw every row at the widest page's width.
  const graphColumns = createMemo(() => {
    let widest = 1;
    for (const commit of state.commits) widest = Math.max(widest, commit.graph?.columns ?? 1);
    return widest;
  });
  const rowH = () => historyRowH();
  const start = () => Math.max(0, Math.floor(scrollTop() / rowH()) - 8);
  const end = () => Math.min(rows().length, start() + Math.ceil(viewHeight() / rowH()) + 18);

  onMount(() => {
    const element = scroller;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewHeight(element.clientHeight));
    observer.observe(element);
    onCleanup(() => observer.disconnect());
  });

  function menuItems(commit: CommitRow): ContextMenuItem[] {
    const head = state.summary?.head;
    const isHead = !!head && (commit.hash === head || head.startsWith(commit.hash));
    return [
      {
        id: "select",
        label: "View commit",
        run: () => void selectCommit(commit.hash),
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
        id: "checkout",
        label: "Check out…",
        run: () =>
          ask({
            title: "Check out this commit?",
            body: `${commit.short} — ${commit.subject}\n\nHEAD becomes detached. Branches are not moved.`,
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
        id: "tag",
        label: "New tag here…",
        run: () => {
          void selectCommit(commit.hash);
          setDialog({ type: "tag" });
        },
      },
      { id: "sep2", label: "", separator: true },
      {
        id: "cherry",
        label: "Cherry-pick…",
        disabled: isHead,
        run: () =>
          ask({
            title: "Cherry-pick this commit?",
            body: `${commit.short} — ${commit.subject}\n\nApplied onto the current branch.`,
            label: "Cherry-pick",
            run: () =>
              runOp("Cherry-picking", () => rpc("cherryPick", { repo: state.repo, rev: commit.hash })),
          }),
      },
      {
        id: "revert",
        label: "Revert…",
        run: () =>
          ask({
            title: "Revert this commit?",
            body: `${commit.short} — ${commit.subject}\n\nCreates a new commit that undoes these changes.`,
            label: "Revert",
            run: () => runOp("Reverting", () => rpc("revert", { repo: state.repo, rev: commit.hash })),
          }),
      },
      {
        id: "rebase",
        label: "Rebase onto…",
        run: () => setDialog({ type: "rebase", onto: commit.hash }),
      },
      { id: "sep3", label: "", separator: true },
      {
        id: "bisect-bad",
        label: "Bisect: mark bad",
        disabled: !state.summary?.bisectInProgress,
        run: () =>
          void runOp("Marking bad", () => rpc("bisectBad", { repo: state.repo, rev: commit.hash })),
      },
      {
        id: "bisect-good",
        label: "Bisect: mark good",
        disabled: !state.summary?.bisectInProgress,
        run: () =>
          void runOp("Marking good", () => rpc("bisectGood", { repo: state.repo, rev: commit.hash })),
      },
      {
        id: "reset-soft",
        label: "Reset soft to here…",
        danger: true,
        run: () =>
          ask({
            title: "Soft reset to this commit?",
            body: `${commit.short} — ${commit.subject}\n\nMoves HEAD. Keeps the index and worktree.`,
            label: "Reset soft",
            danger: true,
            run: () =>
              runOp("Resetting", () =>
                rpc("resetTo", { repo: state.repo, rev: commit.hash, mode: "soft" }),
              ),
          }),
      },
      {
        id: "reset-mixed",
        label: "Reset mixed to here…",
        danger: true,
        run: () =>
          ask({
            title: "Mixed reset to this commit?",
            body: `${commit.short} — ${commit.subject}\n\nMoves HEAD and resets the index. Keeps the worktree.`,
            label: "Reset mixed",
            danger: true,
            run: () =>
              runOp("Resetting", () =>
                rpc("resetTo", { repo: state.repo, rev: commit.hash, mode: "mixed" }),
              ),
          }),
      },
      {
        id: "reset-hard",
        label: "Reset hard to here…",
        danger: true,
        run: () =>
          ask({
            title: "Hard reset to this commit?",
            body: `${commit.short} — ${commit.subject}\n\nMoves HEAD and discards index and worktree changes. This cannot be undone easily.`,
            label: "Reset hard",
            danger: true,
            run: () =>
              runOp("Resetting", () =>
                rpc("resetTo", { repo: state.repo, rev: commit.hash, mode: "hard" }),
              ),
          }),
      },
    ];
  }

  return (
    <section class="history">
      <div class="history-toolbar">
        <button
          class="btn"
          type="button"
          aria-pressed={state.logAll}
          onClick={() => {
            setState({ logAll: !state.logAll, searchHits: null });
            void refresh();
          }}
          title={
            state.logAll
              ? "Showing all branches, tags, and remotes (topo graph). Click for this branch only."
              : "Showing the current branch only. Click to include all branches in the graph."
          }
        >
          {state.logAll ? "All branches" : "This branch"}
        </button>
        <form
          class="search"
          onSubmit={(event) => {
            event.preventDefault();
            void searchHistory();
          }}
        >
          <label class="sr" for="history-search-mode">
            Search by
          </label>
          <select
            id="history-search-mode"
            value={state.searchMode}
            title="Message: commit text. Code: commits that add or remove the text. File: one file's history, across renames."
            onChange={(event) => {
              setSearchMode(event.currentTarget.value as SearchMode);
              if (state.query.trim()) void searchHistory();
            }}
          >
            <option value="message">Message</option>
            <option value="code">Code</option>
            <option value="file">File</option>
          </select>
          <label class="sr" for="history-search">
            Filter history
          </label>
          <input
            id="history-search"
            placeholder={SEARCH_PLACEHOLDER[state.searchMode]}
            title={SEARCH_TITLE[state.searchMode]}
            value={state.query}
            onInput={(event) => {
              const query = event.currentTarget.value;
              setState({ query, searchHits: query.trim() ? state.searchHits : null });
            }}
          />
          <Show when={state.query || state.searchHits}>
            <button class="btn ghost" type="button" onClick={clearQuery}>
              Clear
            </button>
          </Show>
        </form>
      </div>
      <Show when={state.status?.files.length}>
        <button
          class="commit work"
          classList={{ selected: state.selectedCommit === null }}
          type="button"
          onClick={selectWorkingCopy}
        >
          <span class="work-mark" />
          <span class="commit-copy">
            <strong>Working copy</strong>
            <span>{state.status?.files.length} changed</span>
          </span>
        </button>
      </Show>
      <Show when={filtering()}>
        <p class="hint bar">
          <Show
            when={state.searchHits && state.searchMode !== "message"}
            fallback={
              <>
                Filtering loaded commits
                {state.searchHits ? " from a full-history search" : ""}. Lane lines may look incomplete — Clear restores
                the full graph. Press Enter to search the rest of history.
              </>
            }
          >
            {state.searchMode === "file"
              ? `History of ${state.query.trim()}, following renames`
              : `Commits that add or remove “${state.query.trim()}”`}
            {` (${state.searchHits?.length ?? 0}). Clear restores the full graph.`}
          </Show>
        </p>
      </Show>
      <div
        class="history-body"
        classList={{ split: !!selected() }}
        style={
          selected()
            ? { "--detail": `${Math.round(state.historyDetailRatio * 100)}%` }
            : undefined
        }
      >
        <div
          class="history-scroll"
          ref={scroller}
          onScroll={(event) => {
            const element = event.currentTarget;
            setScrollTop(element.scrollTop);
            const nearEnd = element.scrollTop + element.clientHeight > element.scrollHeight - 140;
            if (nearEnd && !loadingMore && !filtering()) {
              loadingMore = true;
              void loadMore().finally(() => {
                loadingMore = false;
              });
            }
          }}
        >
          <div style={{ height: `${rows().length * rowH()}px`, position: "relative" }}>
            <div style={{ transform: `translateY(${start() * rowH()}px)` }}>
              <For each={rows().slice(start(), end())}>
                {(commit) => {
                  const highlight = () => state.highlightRef;
                  const lit = () => {
                    const name = highlight();
                    if (!name) return true;
                    const needle = name.toLowerCase();
                    return commit.refs.some((chip) => {
                      const n = chip.name.toLowerCase();
                      return n === needle || n.endsWith(`/${needle}`);
                    });
                  };
                  const showGhost = () =>
                    !!state.ghostBranch &&
                    state.selectedCommit === commit.hash &&
                    !commit.refs.some((chip) => chip.name === state.ghostBranch);
                  return (
                    <button
                      class="commit"
                      classList={{
                        selected: state.selectedCommit === commit.hash,
                        dim: !!highlight() && !lit(),
                        lit: !!highlight() && lit(),
                      }}
                      type="button"
                      style={{ height: `${rowH()}px` }}
                      onClick={() => void selectCommit(commit.hash)}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        void selectCommit(commit.hash);
                        setMenu({ x: event.clientX, y: event.clientY, commit });
                      }}
                    >
                      <Show
                        when={commit.graph && (commit.graph.columns > 0 || commit.graph.lane >= 0)}
                        fallback={<span class="work-mark flat" />}
                      >
                        <GraphMark row={commit.graph} muted={filtering()} columns={filtering() ? undefined : graphColumns()} />
                      </Show>
                      <span class="commit-copy">
                        <strong>{commit.subject || "(no subject)"}</strong>
                        <span>
                          {commit.author} · {relativeTime(commit.at)} · {commit.short}
                        </span>
                      </span>
                      <span class="chips">
                        <For each={commit.refs.slice(0, 3)}>
                          {(chip) => <em class={chip.kind}>{chip.name}</em>}
                        </For>
                        <For each={prsForCommit(commit)}>
                          {(pr) => <em class="pr">PR #{pr.number}</em>}
                        </For>
                        <Show when={showGhost()}>
                          <em class="ghost">{state.ghostBranch}</em>
                        </Show>
                      </span>
                    </button>
                  );
                }}
              </For>
            </div>
          </div>
          <Show when={rows().length === 0}>
            <p class="hint">{state.query.trim() || state.searchHits ? "No commits match." : "No commits yet."}</p>
          </Show>
          <Show when={!filtering() && state.logMore && state.commits.length >= MAX_LOADED_COMMITS}>
            <p class="hint">
              {state.commits.length.toLocaleString()} commits loaded, the most Trellis keeps at once. Search by message,
              code or file to reach older history.
            </p>
          </Show>
        </div>
        <Show when={selected()}>
          {(commit) => (
            <>
              <div
                class="row-splitter"
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize commit detail"
                onPointerDown={(event) => dragHistoryDetail(event)}
              />
              <div class="history-detail">
                <div class="commit-detail">
                  <strong>{commit().subject}</strong>
                  <p>
                    {commit().author} · {relativeTime(commit().at)} · {commit().short}
                  </p>
                  <div class="row-actions">
                    <button class="mini" type="button" onClick={() => void copyHash(commit().hash)}>
                      Copy hash
                    </button>
                    <button
                      class="mini"
                      type="button"
                      onClick={() => setDialog({ type: "rebase", onto: commit().hash })}
                    >
                      Rebase onto…
                    </button>
                    <button
                      class="mini"
                      type="button"
                      onClick={() =>
                        ask({
                          title: "Cherry-pick this commit?",
                          body: "The commit is applied onto the current branch.",
                          label: "Cherry-pick",
                          run: () =>
                            runOp("Cherry-picking", () =>
                              rpc("cherryPick", { repo: state.repo, rev: commit().hash }),
                            ),
                        })
                      }
                    >
                      Cherry-pick
                    </button>
                  </div>
                </div>
                <ul class="file-list">
                  <For each={state.commitFiles}>
                    {(file) => (
                      <li classList={{ selected: state.selectedPath === file.path }}>
                        <button type="button" class="file-main" onClick={() => selectPath(file.path, false)}>
                          <em data-status={file.status}>{file.status}</em>
                          <span title={file.path}>{file.path}</span>
                        </button>
                        <button
                          class="mini"
                          type="button"
                          title={`History of ${file.path}`}
                          onClick={() => void showFileHistory(file.path)}
                        >
                          History
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
                <Show when={state.commitFiles.length === 0}>
                  <p class="hint">{state.filesLoading ? "Loading files…" : "This commit does not change any files."}</p>
                </Show>
              </div>
            </>
          )}
        </Show>
      </div>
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
    </section>
  );
}

const SEARCH_PLACEHOLDER: Record<SearchMode, string> = {
  message: "Filter history",
  code: "Code added or removed",
  file: "path/to/file",
};

const SEARCH_TITLE: Record<SearchMode, string> = {
  message: "Type to filter loaded commits. Press Enter to search the full history.",
  code: "Press Enter to list commits that add or remove this text (git log -S).",
  file: "Press Enter to list commits that touched this file, following renames.",
};

function prsForCommit(commit: CommitRow) {
  return state.pullRequests.filter((pr) =>
    commit.refs.some((chip) => {
      const name = chip.name.replace(/^head -> /i, "");
      return name === pr.headRefName || name.endsWith(`/${pr.headRefName}`);
    }),
  );
}

async function copyHash(hash: string) {
  try {
    await navigator.clipboard.writeText(hash);
    toast("Hash copied");
  } catch {
    toast("Could not copy the hash", "error");
  }
}

function dragHistoryDetail(event: PointerEvent) {
  const parent = (event.currentTarget as HTMLElement).parentElement;
  if (!parent) return;
  event.preventDefault();
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  const move = (ev: PointerEvent) => {
    const rect = parent.getBoundingClientRect();
    const fromBottom = (rect.bottom - ev.clientY) / rect.height;
    setHistoryDetailRatio(fromBottom);
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}
