import { onCleanup, onMount, Show } from "solid-js";
import { Changes } from "./components/Changes";
import { DiffPane } from "./components/DiffPane";
import { History } from "./components/History";
import { Overlays } from "./components/Overlays";
import { RepoTabs } from "./components/RepoTabs";
import { Sidebar } from "./components/Sidebar";
import { Toolbar } from "./components/Toolbar";
import { Welcome } from "./components/Welcome";
import { openExternal } from "./openExternal";
import {
  bindEffects,
  commitAndPush,
  commitNow,
  loadAssistMeta,
  loadGitEngine,
  loadRecent,
  openLaunchPath,
  performRedo,
  performUndo,
  probeServer,
  refresh,
  runWatchLoop,
  runOp,
  setContextWidth,
  setDialog,
  setSidebarWidth,
  setState,
  setWorkspaceMode,
  stashWorkingCopy,
  state,
} from "./store";
import { loadKeybindings, matchBinding } from "./keybindings";
import { launchPath, rpc } from "./api";
import { bindUiFit } from "./uiScale";
import { Tip } from "./components/Tip";

export default function App() {
  bindEffects();
  onMount(() => {
    void probeServer();
    void loadRecent();
    void loadAssistMeta();
    void loadGitEngine();
    void launchPath().then((path) => {
      if (path) void openLaunchPath(path);
    });
    document.documentElement.dataset.toolbar = state.toolbarSize;
    const unbindFit = bindUiFit();
    let lastFocus = 0;
    const watchStop = { stopped: false };
    void runWatchLoop(watchStop);
    const bindings = loadKeybindings();
    const typing = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    };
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
      if (matchBinding(event, bindings.commitPush)) {
        if (typing(event)) return;
        event.preventDefault();
        void commitAndPush();
        return;
      }
      if (matchBinding(event, bindings.commit) || (meta && event.key === "Enter" && !bindings.commit)) {
        if (typing(event)) return;
        event.preventDefault();
        void commitNow();
        return;
      }
      if (matchBinding(event, bindings.refresh)) {
        event.preventDefault();
        void refresh();
        return;
      }
      if (matchBinding(event, bindings.branch)) {
        if (typing(event) || !state.repo) return;
        event.preventDefault();
        setDialog({ type: "branch" });
        return;
      }
      if (matchBinding(event, bindings.stash)) {
        if (typing(event) || !state.repo) return;
        event.preventDefault();
        void stashWorkingCopy(false);
        return;
      }
      if (matchBinding(event, bindings.push)) {
        if (typing(event) || !state.repo) return;
        event.preventDefault();
        setDialog({ type: "push" });
        return;
      }
      if (matchBinding(event, bindings.fetch)) {
        if (typing(event) || !state.repo) return;
        event.preventDefault();
        void runOp("Fetching", () => rpc("fetch", { repo: state.repo }));
        return;
      }
      if (matchBinding(event, bindings.undo)) {
        if (typing(event)) return;
        event.preventDefault();
        void performUndo();
        return;
      }
      if (matchBinding(event, bindings.redo)) {
        if (typing(event)) return;
        event.preventDefault();
        void performRedo();
        return;
      }
      if (matchBinding(event, bindings.openFolder)) {
        if (typing(event) || !state.repo) return;
        event.preventDefault();
        void openExternal("folder", state.repo);
        return;
      }
      if (matchBinding(event, bindings.openTerminal)) {
        if (typing(event) || !state.repo) return;
        event.preventDefault();
        void openExternal("terminal", state.repo);
        return;
      }
      if (matchBinding(event, bindings.openEditor)) {
        if (typing(event) || !state.repo) return;
        event.preventDefault();
        void openExternal("code", state.repo);
        return;
      }
      if (event.key === "Escape") {
        if (typing(event) && (event.target as HTMLElement).tagName === "TEXTAREA") return;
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
      watchStop.stopped = true;
      unbindFit();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("focus", onFocus);
    });
  });

  return (
    <div
      class="app"
      classList={{
        "toolbar-compact": state.toolbarSize === "compact",
        "toolbar-comfortable": state.toolbarSize === "comfortable",
        "toolbar-large": state.toolbarSize === "large",
        "has-tabs": state.repoTabs.length > 0,
      }}
      data-toolbar={state.toolbarSize}
      aria-busy={state.busy ? "true" : "false"}
    >
      <Show when={state.repoTabs.length > 0}>
        <RepoTabs />
      </Show>
      <Show
        when={state.repo && state.summary}
        fallback={
          <Show when={state.repo} fallback={<Welcome />}>
            <p class="loading">Reading repository…</p>
          </Show>
        }
      >
        <Toolbar />
        <div
          class="body"
          style={{
            "grid-template-columns": `${state.sidebarWidth}px 6px ${state.contextWidth}px 6px minmax(0, 1fr)`,
          }}
        >
          <Sidebar />
          <div
            class="col-splitter"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            onPointerDown={(event) => dragSidebar(event)}
          />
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
              <Tip
                class="workspace-tip"
                title="Working copy vs History"
                body="Working copy is your unfinished edits (stage → commit). History is past commits — safe to browse. Discard in Working copy removes uncommitted work unless you Snapshot/Stash first. Avoid force-pushing shared History branches."
              />
            </div>
            <Show when={state.workspaceMode === "work"}>
              <Changes />
            </Show>
            <Show when={state.workspaceMode === "history"}>
              <History />
            </Show>
          </section>
          <div
            class="col-splitter"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize workspace column"
            onPointerDown={(event) => dragContext(event)}
          />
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

function dragSidebar(event: PointerEvent) {
  const body = (event.currentTarget as HTMLElement).parentElement;
  if (!body) return;
  event.preventDefault();
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  const move = (ev: PointerEvent) => {
    const rect = body.getBoundingClientRect();
    setSidebarWidth(ev.clientX - rect.left);
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

function dragContext(event: PointerEvent) {
  const body = (event.currentTarget as HTMLElement).parentElement;
  if (!body) return;
  event.preventDefault();
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  const move = (ev: PointerEvent) => {
    const rect = body.getBoundingClientRect();
    setContextWidth(ev.clientX - rect.left - state.sidebarWidth - 6);
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}
