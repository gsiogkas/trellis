import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { relativeTime } from "../format";
import { clearQuery, loadMore, refresh, searchHistory, selectCommit, selectWorkingCopy, setState, state } from "../store";
import { GraphMark } from "./GraphMark";

const ROW = 36;

export function History() {
  const [scrollTop, setScrollTop] = createSignal(0);
  const [viewHeight, setViewHeight] = createSignal(320);
  let scroller: HTMLDivElement | undefined;
  let loadingMore = false;

  const filtering = () => state.query.trim().length > 0 || state.searchHits !== null;
  const rows = () => {
    if (state.searchHits) return state.searchHits;
    const query = state.query.trim().toLowerCase();
    if (!query) return state.commits;
    return state.commits.filter(
      (commit) =>
        commit.subject.toLowerCase().includes(query) ||
        commit.author.toLowerCase().includes(query) ||
        commit.short.startsWith(query) ||
        commit.hash.startsWith(query),
    );
  };
  const start = () => Math.max(0, Math.floor(scrollTop() / ROW) - 8);
  const end = () => Math.min(rows().length, start() + Math.ceil(viewHeight() / ROW) + 18);

  onMount(() => {
    const element = scroller;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewHeight(element.clientHeight));
    observer.observe(element);
    onCleanup(() => observer.disconnect());
  });

  return (
    <section class="history">
      <div class="history-toolbar">
        <button
          class="btn"
          type="button"
          aria-pressed={state.logAll}
          onClick={() => {
            setState("logAll", !state.logAll);
            void refresh();
          }}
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
          <label class="sr" for="history-search">
            Filter history
          </label>
          <input
            id="history-search"
            placeholder="Filter history"
            title="Type to filter loaded commits. Press Enter to search the full history."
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
        <p class="hint bar">Graph hidden while filtering. Press Enter in the search box to search the full history.</p>
      </Show>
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
        <div style={{ height: `${rows().length * ROW}px`, position: "relative" }}>
          <div style={{ transform: `translateY(${start() * ROW}px)` }}>
            <For each={rows().slice(start(), end())}>
              {(commit) => (
                <button
                  class="commit"
                  classList={{ selected: state.selectedCommit === commit.hash }}
                  type="button"
                  style={{ height: `${ROW}px` }}
                  onClick={() => void selectCommit(commit.hash)}
                >
                  <Show when={!filtering()} fallback={<span class="work-mark flat" />}>
                    <GraphMark row={commit.graph} />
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
                  </span>
                </button>
              )}
            </For>
          </div>
        </div>
        <Show when={rows().length === 0}>
          <p class="hint">{state.query.trim() || state.searchHits ? "No commits match." : "No commits yet."}</p>
        </Show>
      </div>
    </section>
  );
}
