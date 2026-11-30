import { For, Show } from "solid-js";
import { closeRepoTab, openRepo, setDialog, state } from "../store";

export function RepoTabs() {
  return (
    <div class="repo-tabs" role="tablist" aria-label="Open repositories">
      <For each={state.repoTabs}>
        {(tab) => (
          <div class="repo-tab" classList={{ active: state.repo === tab.path }} role="presentation">
            <button
              type="button"
              role="tab"
              aria-selected={state.repo === tab.path}
              title={tab.path}
              onClick={() => {
                if (state.repo !== tab.path) void openRepo(tab.path);
              }}
            >
              <strong>{tab.name}</strong>
            </button>
            <button
              class="repo-tab-close"
              type="button"
              title={`Close ${tab.name}`}
              aria-label={`Close ${tab.name}`}
              onClick={(event) => {
                event.stopPropagation();
                closeRepoTab(tab.path);
              }}
            >
              ×
            </button>
          </div>
        )}
      </For>
      <button
        class="repo-tab-add"
        type="button"
        title="Open another repository"
        aria-label="Open another repository"
        onClick={() => setDialog({ type: "open" })}
      >
        +
      </button>
      <Show when={state.repoTabs.length === 0}>
        <span class="hint">No open repos</span>
      </Show>
    </div>
  );
}
