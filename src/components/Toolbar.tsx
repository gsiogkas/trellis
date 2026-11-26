import { Show } from "solid-js";
import { rpc } from "../api";
import { branchLabel } from "../format";
import { ask, clearQuery, draftMessage, refresh, runOp, searchHistory, setDialog, setState, state, toggleTheme } from "../store";

export function Toolbar() {
  const label = () => branchLabel(state.summary?.branch ?? null, !!state.summary?.detached, state.summary?.headShort ?? null);
  const publish = () => !state.summary?.upstream && !state.summary?.detached;
  return (
    <header class="toolbar">
      <div class="brand">
        <span class="mark">Trellis</span>
        <strong title={state.summary?.path}>{state.summary?.name}</strong>
      </div>
      <button class="branch-pill" type="button" onClick={() => setState("sidebar", "branches")} title="Show branches">
        {label()}
        <Show when={(state.summary?.ahead ?? 0) > 0}>
          <span class="count">↑{state.summary?.ahead}</span>
        </Show>
        <Show when={(state.summary?.behind ?? 0) > 0}>
          <span class="count">↓{state.summary?.behind}</span>
        </Show>
      </button>
      <div class="toolbar-actions">
        <button class="btn" type="button" onClick={() => void runOp("Fetching", () => rpc("fetch", { repo: state.repo }))}>
          Fetch
        </button>
        <button class="btn" type="button" onClick={() => void runOp("Pulling", () => rpc("pull", { repo: state.repo }))}>
          Pull
        </button>
        <button
          class="btn"
          type="button"
          onClick={() =>
            void runOp(publish() ? "Publishing" : "Pushing", () =>
              rpc("push", { repo: state.repo, setUpstream: publish() }),
            )
          }
        >
          {publish() ? "Publish" : "Push"}
        </button>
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
      </div>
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
      <button class="btn ghost" type="button" onClick={() => void refresh()}>
        Refresh
      </button>
      <button class="btn ghost" type="button" onClick={() => setState("palette", true)}>
        Commands
      </button>
      <Show when={state.repo}>
        <button
          class="btn ghost"
          type="button"
          title="Local briefing of branch, recent commits, and dirtiness"
          onClick={() => void draftMessage("heuristic", "insight")}
        >
          Insight
        </button>
      </Show>
      <button
        class="btn ghost"
        type="button"
        title="Cycle theme (dark, light, slate, forest)"
        onClick={toggleTheme}
      >
        Theme · {state.theme}
      </button>
      <button
        class="btn ghost"
        type="button"
        onClick={() =>
          ask({
            title: "Undo the last commit?",
            body: "The latest commit is removed and its changes stay staged. This does not change the remote.",
            label: "Undo commit",
            danger: true,
            run: () => runOp("Undoing commit", () => rpc("undoLastCommit", { repo: state.repo })),
          })
        }
      >
        Undo
      </button>
      <button class="btn ghost" type="button" onClick={() => setDialog({ type: "open" })}>
        Open
      </button>
    </header>
  );
}
