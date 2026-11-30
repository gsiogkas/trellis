import { onCleanup, onMount, Show } from "solid-js";
import { Changes } from "./components/Changes";
import { DiffPane } from "./components/DiffPane";
import { History } from "./components/History";
import { Overlays } from "./components/Overlays";
import { Sidebar } from "./components/Sidebar";
import { Toolbar } from "./components/Toolbar";
import { Welcome } from "./components/Welcome";
import {
  bindEffects,
  commitNow,
  loadAssistMeta,
  loadGitEngine,
  loadRecent,
  pollWatch,
  probeServer,
  refresh,
  setDialog,
  setState,
  setWorkspaceMode,
  state,
} from "./store";
import { loadKeybindings, matchBinding } from "./keybindings";

export default function App() {
  bindEffects();
  onMount(() => {
    void probeServer();
    void loadRecent();
    void loadAssistMeta();
    void loadGitEngine();
    let lastFocus = 0;
    const watchTimer = window.setInterval(() => void pollWatch(), 1500);
    const bindings = loadKeybindings();
    const onKey = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (matchBinding(event, bindings.palette) || (meta && key === "k" && !bindings.palette)) {
        event.preventDefault();
        setState("palette", !state.palette);
        return;
      }
      if (matchBinding(event, bindings.open) || (meta && key === "o" && !bindings.open)) {
        event.preventDefault();
        setDialog({ type: "open" });
        return;
      }
      if (matchBinding(event, bindings.commit) || (meta && event.key === "Enter" && !bindings.commit)) {
        const tag = (event.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        event.preventDefault();
        void commitNow();
        return;
      }
      if (matchBinding(event, bindings.refresh)) {
        event.preventDefault();
        void refresh();
        return;
      }
      if (event.key === "Escape") {
        const tag = (event.target as HTMLElement | null)?.tagName;
        if (tag === "TEXTAREA") return;
        setState("palette", false);
        setDialog(null);
      }
    };
    const onFocus = () => {
      if (!state.repo) return;
      const now = Date.now();
      if (now - lastFocus < 3000) return;
      lastFocus = now;
      void refresh();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("focus", onFocus);
    onCleanup(() => {
      window.clearInterval(watchTimer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("focus", onFocus);
    });
  });

  return (
    <div class="app" aria-busy={state.busy ? "true" : "false"}>
      <Show
        when={state.repo && state.summary}
        fallback={
          <Show when={state.repo} fallback={<Welcome />}>
            <p class="loading">Reading repository…</p>
          </Show>
        }
      >
        <Toolbar />
        <div class="body">
          <Sidebar />
          <section class="context-col" aria-label="Workspace">
            <div class="workspace-tabs" role="tablist" aria-label="Workspace mode">
              <button
                type="button"
                role="tab"
                aria-selected={state.workspaceMode === "work"}
                onClick={() => setWorkspaceMode("work")}
              >
                Working copy
                <Show when={(state.status?.files.length ?? 0) > 0}>
                  <em>{state.status?.files.length}</em>
                </Show>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={state.workspaceMode === "history"}
                onClick={() => setWorkspaceMode("history")}
              >
                History
              </button>
            </div>
            <Show when={state.workspaceMode === "work"}>
              <Changes />
            </Show>
            <Show when={state.workspaceMode === "history"}>
              <History />
            </Show>
          </section>
          <DiffPane />
        </div>
        <footer class="statusbar">
          <span title={state.summary?.path ?? ""}>{state.summary?.path}</span>
          <Show when={state.summary?.gpgSign}>
            <span title={state.summary?.signingKey ?? ""}>
              signing:{state.summary?.signingFormat || "gpg"}
            </span>
          </Show>
          <span>
            {state.busy ??
              (state.workspaceMode === "history"
                ? state.commits.length === 1
                  ? "1 commit loaded"
                  : `${state.commits.length} commits loaded`
                : state.status?.files.length
                  ? `${state.status.files.length} changed`
                  : "Clean working tree")}
          </span>
          <span>{state.version}</span>
        </footer>
      </Show>
      <Overlays />
      <Show when={state.busy}>
        <div class="progress" />
      </Show>
    </div>
  );
}
