import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { rpc } from "../api";
import { branchLabel } from "../format";
import { Icon, type IconName } from "../icons";
import { openExternal } from "../openExternal";
import {
  ask,
  draftMessage,
  openTerminal,
  openUpstreamDiff,
  performRedo,
  performUndo,
  refresh,
  runOp,
  setDialog,
  setPullMode,
  setState,
  stashWorkingCopy,
  state,
  takeSnapshot,
  toggleTheme,
} from "../store";
import type { PullMode, ToolbarSize } from "../types";
import { uiFit } from "../uiScale";

type RibbonMode = "ribbon" | "menus";

const PULL_LABELS: Record<PullMode, string> = {
  default: "Pull",
  ff: "Pull (ff)",
  "ff-only": "Pull (ff-only)",
  rebase: "Pull (rebase)",
  fetch: "Fetch all",
};

export function Toolbar() {
  const label = () =>
    branchLabel(state.summary?.branch ?? null, !!state.summary?.detached, state.summary?.headShort ?? null);
  const publish = () => !state.summary?.upstream && !state.summary?.detached;
  const dirty = () => !!state.summary?.dirty || (state.status?.files.length ?? 0) > 0;
  const hasUpstream = () => !!state.summary?.upstream;
  const canPush = () => publish() || (state.summary?.ahead ?? 0) > 0;
  const canPull = () => hasUpstream();
  const canFetch = () => (state.remotes?.length ?? 0) > 0;
  const canStash = () => dirty();
  const hasStashes = () => state.stashes.length > 0;
  const canUndo = () => state.undoStack.length > 0 || (state.commits?.length ?? 0) > 0;
  const canRedo = () => state.redoStack.length > 0;

  const [fit, setFit] = createSignal<ToolbarSize>(state.toolbarSize);
  const [mode, setMode] = createSignal<RibbonMode>("ribbon");
  const [menuOpen, setMenuOpen] = createSignal<string | null>(null);
  const [shellEl, setShellEl] = createSignal<HTMLElement | undefined>();
  const [trackEl, setTrackEl] = createSignal<HTMLElement | undefined>();

  const showLabels = () => fit() !== "compact";
  const iconSize = () => {
    const extra = uiFit() === "wide" ? 2 : uiFit() === "roomy" ? 1 : 0;
    return (fit() === "large" ? 22 : fit() === "comfortable" ? 18 : 16) + extra;
  };

  createEffect(() => {
    const pref = state.toolbarSize;
    const shell = shellEl();
    const track = trackEl();
    if (!shell || !track || typeof ResizeObserver === "undefined") return;

    let timer = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 20);
    };

    const measure = () => {
      const width = Math.max(0, shell.clientWidth - 16);
      const densities: ToolbarSize[] =
        pref === "large"
          ? ["large", "comfortable", "compact"]
          : pref === "comfortable"
            ? ["comfortable", "compact"]
            : ["compact"];

      let picked: ToolbarSize = densities[densities.length - 1]!;
      for (const density of densities) {
        applyProbe(shell, track, density);
        if (track.scrollWidth <= width + 1) {
          picked = density;
          break;
        }
        picked = density;
      }

      applyProbe(shell, track, picked);
      const overflow = track.scrollWidth > width + 2;
      setFit(picked);
      setMode(overflow ? "menus" : "ribbon");
      // Restore live classes for the chosen mode/density.
      shell.classList.toggle("mode-menus", overflow);
      shell.classList.remove("fit-large", "fit-comfortable", "fit-compact", "probe-compact", "probe-comfortable", "probe-large");
      shell.classList.add(overflow ? "fit-compact" : `fit-${picked}`);
    };

    measure();
    const ro = new ResizeObserver(schedule);
    ro.observe(shell);
    ro.observe(track);
    onCleanup(() => {
      window.clearTimeout(timer);
      ro.disconnect();
    });
  });

  createEffect(() => {
    document.documentElement.dataset.toolbarFit = mode() === "menus" ? "compact" : fit();
  });

  onCleanup(() => {
    delete document.documentElement.dataset.toolbarFit;
  });

  createEffect(() => {
    if (menuOpen() === null) return;
    const onDoc = (event: MouseEvent) => {
      const target = event.target as Node | null;
      const shell = shellEl();
      if (shell && target && !shell.contains(target)) setMenuOpen(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(null);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    onCleanup(() => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    });
  });

  const fetchAction = () => void runOp("Fetching", () => rpc("fetch", { repo: state.repo }));
  const pullAction = () =>
    void runOp(state.pullMode === "fetch" ? "Fetching" : "Pulling", () =>
      rpc("pull", { repo: state.repo, mode: state.pullMode }),
    );
  const pushAction = () =>
    void runOp(publish() ? "Publishing" : "Pushing", () =>
      rpc("push", {
        repo: state.repo,
        setUpstream: publish(),
        force: false,
        forceWithLease: false,
        tags: false,
      }),
    );
  const undoAction = () => {
    if (state.undoStack.length) {
      void performUndo();
      return;
    }
    ask({
      title: "Undo the last commit?",
      body: "The latest commit is removed and its changes stay staged. This does not change the remote.",
      label: "Undo commit",
      danger: true,
      run: () =>
        runOp("Undoing commit", () => rpc("undoLastCommit", { repo: state.repo }), {
          label: "Undo commit",
          undo: async () => {
            /* soft undo already happened; redo not available without message */
          },
        }),
    });
  };

  const syncItems = createMemo(() => [
    { id: "fetch", label: "Fetch", disabled: !canFetch(), run: fetchAction },
    {
      id: "pull",
      label: PULL_LABELS[state.pullMode],
      disabled: state.pullMode === "fetch" ? !canFetch() : !canPull(),
      run: pullAction,
    },
    {
      id: "push",
      label: publish() ? "Publish" : "Push",
      disabled: !canPush() && !publish(),
      run: pushAction,
    },
    {
      id: "push-opts",
      label: "Push options…",
      disabled: !state.repo,
      run: () => setDialog({ type: "push" }),
    },
    {
      id: "stash",
      label: "Stash",
      disabled: !canStash(),
      run: () => void stashWorkingCopy(false),
    },
    {
      id: "pop",
      label: "Pop stash",
      disabled: !hasStashes(),
      run: () =>
        ask({
          title: "Pop the latest stash?",
          body: "Applies stash@{0} and removes it. Open Stashes in the sidebar for Apply / Drop on older entries.",
          label: "Pop stash",
          run: () => runOp("Popping stash", () => rpc("stashPop", { repo: state.repo, index: 0 })),
        }),
    },
    {
      id: "snapshot",
      label: "Snapshot",
      disabled: !canStash(),
      run: () => void takeSnapshot(),
    },
  ]);

  const branchItems = createMemo(() => [
    {
      id: "branches",
      label: `Branch · ${label()}`,
      disabled: false,
      run: () => setState("sidebar", "branches"),
    },
    {
      id: "new-branch",
      label: "New branch…",
      disabled: false,
      run: () => setDialog({ type: "branch" }),
    },
    {
      id: "upstream",
      label: "Diff vs upstream",
      disabled:
        !hasUpstream() || ((state.summary?.ahead ?? 0) === 0 && (state.summary?.behind ?? 0) === 0),
      run: () => void openUpstreamDiff(),
    },
  ]);

  const toolItems = createMemo(() => [
    { id: "open", label: "Open…", disabled: false, run: () => setDialog({ type: "open" }) },
    {
      id: "folder",
      label: "Reveal folder",
      disabled: !state.repo,
      run: () => state.repo && void openExternal("folder", state.repo),
    },
    {
      id: "code",
      label: "Open in editor",
      disabled: !state.repo,
      run: () => state.repo && void openExternal("code", state.repo),
    },
    {
      id: "terminal",
      label: "Terminal",
      disabled: false,
      run: () => (state.repo ? void openExternal("terminal", state.repo) : openTerminal()),
    },
    { id: "commands", label: "Commands", disabled: false, run: () => setState("palette", true) },
    {
      id: "insight",
      label: "Insight",
      disabled: false,
      run: () => void draftMessage("heuristic", "insight"),
    },
    { id: "theme", label: `Theme · ${state.theme}`, disabled: false, run: toggleTheme },
    { id: "refresh", label: "Refresh", disabled: false, run: () => void refresh() },
    {
      id: "undo",
      label: state.undoStack.length
        ? `Undo · ${state.undoStack[state.undoStack.length - 1]?.label}`
        : "Undo",
      disabled: !canUndo(),
      run: undoAction,
    },
    {
      id: "redo",
      label: canRedo() ? `Redo · ${state.redoStack[state.redoStack.length - 1]?.label}` : "Redo",
      disabled: !canRedo(),
      run: () => void performRedo(),
    },
  ]);

  return (
    <header
      class="toolbar"
      classList={{
        "fit-compact": fit() === "compact",
        "fit-comfortable": fit() === "comfortable",
        "fit-large": fit() === "large",
        "mode-menus": mode() === "menus",
      }}
      role="toolbar"
      aria-label="Repository actions"
      ref={setShellEl}
    >
      {/* Always mounted so overflow can be measured even while menus are shown. */}
      <div class="toolbar-track" ref={setTrackEl} aria-hidden={mode() === "menus" ? "true" : undefined}>
        <div class="toolbar-group">
          <ToolBtn
            icon="fetch"
            label="Fetch"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title={canFetch() ? "Fetch and prune remotes" : "Add a remote to enable Fetch"}
            ready={canFetch()}
            disabled={!canFetch()}
            onClick={fetchAction}
          />
          <div class="tool-split" classList={{ ready: canPull() || state.pullMode === "fetch" }}>
            <ToolBtn
              icon="pull"
              label={PULL_LABELS[state.pullMode]}
              showLabel={showLabels()}
              iconSize={iconSize()}
              title={
                state.pullMode === "fetch"
                  ? "Fetch all remotes and prune"
                  : canPull()
                    ? `${PULL_LABELS[state.pullMode]} into the current branch`
                    : "Set an upstream to enable Pull"
              }
              ready={state.pullMode === "fetch" ? canFetch() : canPull()}
              disabled={state.pullMode === "fetch" ? !canFetch() : !canPull()}
              onClick={pullAction}
            />
            <label class="tool-split-menu" title="Pull strategy">
              <span class="sr">Pull strategy</span>
              <select
                value={state.pullMode}
                disabled={!state.repo}
                onChange={(event) => setPullMode(event.currentTarget.value as PullMode)}
              >
                <option value="default">Pull (default)</option>
                <option value="ff">Pull (fast-forward if possible)</option>
                <option value="ff-only">Pull (fast-forward only)</option>
                <option value="rebase">Pull (rebase)</option>
                <option value="fetch">Fetch all</option>
              </select>
            </label>
          </div>
          <div class="tool-split" classList={{ ready: canPush() || publish() }}>
            <ToolBtn
              icon={publish() ? "publish" : "push"}
              label={publish() ? "Publish" : "Push"}
              showLabel={showLabels()}
              iconSize={iconSize()}
              title={
                publish()
                  ? "Push and set upstream"
                  : canPush()
                    ? "Push to upstream"
                    : "Nothing to push (branch is up to date)"
              }
              ready={canPush() || publish()}
              disabled={!canPush() && !publish()}
              onClick={pushAction}
            />
            <button
              class="tool-split-menu btn ghost"
              type="button"
              title="Push options"
              disabled={!state.repo}
              onClick={() => setDialog({ type: "push" })}
            >
              ▾
            </button>
          </div>
          <span class="toolbar-sep" aria-hidden="true" />
          <ToolBtn
            icon="stash"
            label="Stash"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title={canStash() ? "Stash working-tree changes" : "No local changes to stash"}
            ready={canStash()}
            disabled={!canStash()}
            onClick={() => void stashWorkingCopy(false)}
          />
          <ToolBtn
            icon="stashPop"
            label="Pop"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title={hasStashes() ? "Pop the latest stash" : "No stashes to pop"}
            ready={hasStashes()}
            disabled={!hasStashes()}
            onClick={() =>
              ask({
                title: "Pop the latest stash?",
                body: "Applies stash@{0} and removes it. Open Stashes in the sidebar for Apply / Drop on older entries.",
                label: "Pop stash",
                run: () => runOp("Popping stash", () => rpc("stashPop", { repo: state.repo, index: 0 })),
              })
            }
          />
          <ToolBtn
            icon="snapshot"
            label="Snapshot"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title={canStash() ? "Park a WIP snapshot (keeps working tree)" : "No local changes to snapshot"}
            ready={canStash()}
            disabled={!canStash()}
            onClick={() => void takeSnapshot()}
          />
        </div>

        <div class="toolbar-spacer" aria-hidden="true" />

        <div class="toolbar-context">
          <div class="toolbar-repo">
            <span class="mark">Trellis</span>
            <strong title={state.summary?.path}>{state.summary?.name}</strong>
          </div>
          <button
            class="branch-pill"
            type="button"
            onClick={() => setState("sidebar", "branches")}
            title="Show branches"
          >
            <Icon name="branch" size={14} />
            <span>{label()}</span>
            <Show when={(state.summary?.ahead ?? 0) > 0}>
              <span class="count">↑{state.summary?.ahead}</span>
            </Show>
            <Show when={(state.summary?.behind ?? 0) > 0}>
              <span class="count">↓{state.summary?.behind}</span>
            </Show>
          </button>
          <ToolBtn
            icon="branchPlus"
            label="New Branch"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title="Create a branch"
            ready
            onClick={() => setDialog({ type: "branch" })}
          />
          <ToolBtn
            icon="history"
            label="vs Upstream"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title={hasUpstream() ? `Diff ${state.summary?.upstream}…HEAD` : "No upstream configured"}
            ready={
              hasUpstream() && ((state.summary?.ahead ?? 0) > 0 || (state.summary?.behind ?? 0) > 0)
            }
            disabled={
              !hasUpstream() ||
              ((state.summary?.ahead ?? 0) === 0 && (state.summary?.behind ?? 0) === 0)
            }
            onClick={() => void openUpstreamDiff()}
          />
        </div>

        <div class="toolbar-spacer" aria-hidden="true" />

        <div class="toolbar-group">
          <ToolBtn
            icon="open"
            label="Open"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title="Open another repository"
            ready
            onClick={() => setDialog({ type: "open" })}
          />
          <ToolBtn
            icon="folder"
            label="Folder"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title="Reveal repository in the file manager"
            ready={!!state.repo}
            disabled={!state.repo}
            onClick={() => state.repo && void openExternal("folder", state.repo)}
          />
          <ToolBtn
            icon="code"
            label="Editor"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title="Open repository in VS Code"
            ready={!!state.repo}
            disabled={!state.repo}
            onClick={() => state.repo && void openExternal("code", state.repo)}
          />
          <ToolBtn
            icon="console"
            label="Terminal"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title="Open system terminal here (or Trellis command runner via Commands)"
            ready
            onClick={() => (state.repo ? void openExternal("terminal", state.repo) : openTerminal())}
          />
          <ToolBtn
            icon="commands"
            label="Commands"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title="Command palette (Ctrl+K)"
            ready
            onClick={() => setState("palette", true)}
          />
          <ToolBtn
            icon="spark"
            label="Insight"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title="Local briefing of branch, recent commits, and dirtiness"
            ready
            onClick={() => void draftMessage("heuristic", "insight")}
          />
          <ToolBtn
            icon="appearance"
            label="Theme"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title={`Theme · ${state.theme} (click to cycle)`}
            ready
            onClick={toggleTheme}
          />
          <ToolBtn
            icon="refresh"
            label="Refresh"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title="Reload workspace"
            ready
            onClick={() => void refresh()}
          />
          <ToolBtn
            icon="undo"
            label="Undo"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title={
              state.undoStack.length
                ? `Undo · ${state.undoStack[state.undoStack.length - 1]?.label}`
                : canUndo()
                  ? "Soft-reset the latest commit"
                  : "Nothing to undo"
            }
            ready={canUndo()}
            disabled={!canUndo()}
            onClick={undoAction}
          />
          <ToolBtn
            icon="redo"
            label="Redo"
            showLabel={showLabels()}
            iconSize={iconSize()}
            title={
              canRedo()
                ? `Redo · ${state.redoStack[state.redoStack.length - 1]?.label}`
                : "Nothing to redo"
            }
            ready={canRedo()}
            disabled={!canRedo()}
            onClick={() => void performRedo()}
          />
        </div>
      </div>

      <div class="toolbar-menus" hidden={mode() !== "menus"}>
        <div class="toolbar-repo menus">
          <strong title={state.summary?.path}>{state.summary?.name}</strong>
        </div>
        <ToolMenu
          label="Sync"
          open={menuOpen() === "sync"}
          onToggle={() => setMenuOpen((cur) => (cur === "sync" ? null : "sync"))}
          items={syncItems()}
          onPick={() => setMenuOpen(null)}
        />
        <ToolMenu
          label="Branch"
          open={menuOpen() === "branch"}
          onToggle={() => setMenuOpen((cur) => (cur === "branch" ? null : "branch"))}
          items={branchItems()}
          onPick={() => setMenuOpen(null)}
        />
        <ToolMenu
          label="Tools"
          open={menuOpen() === "tools"}
          onToggle={() => setMenuOpen((cur) => (cur === "tools" ? null : "tools"))}
          items={toolItems()}
          onPick={() => setMenuOpen(null)}
        />
      </div>
    </header>
  );
}

/** Temporarily apply density classes so scrollWidth reflects that layout. */
function applyProbe(shell: HTMLElement, track: HTMLElement, density: ToolbarSize) {
  shell.classList.remove(
    "fit-large",
    "fit-comfortable",
    "fit-compact",
    "probe-large",
    "probe-comfortable",
    "probe-compact",
    "mode-menus",
  );
  shell.classList.add(`fit-${density}`, `probe-${density}`);
  track.querySelectorAll<HTMLElement>(".tool-btn").forEach((btn) => {
    if (density === "compact") btn.classList.remove("labeled");
    else btn.classList.add("labeled");
  });
  track.querySelectorAll<HTMLElement>(".toolbar-repo .mark").forEach((mark) => {
    mark.style.display = density === "large" ? "" : "none";
  });
  void track.offsetWidth;
}

function ToolMenu(props: {
  label: string;
  open: boolean;
  onToggle: () => void;
  onPick: () => void;
  items: Array<{ id: string; label: string; disabled: boolean; run: () => void }>;
}) {
  return (
    <div class="tool-menu" classList={{ open: props.open }}>
      <button
        class="tool-menu-btn"
        type="button"
        aria-expanded={props.open}
        aria-haspopup="menu"
        onClick={props.onToggle}
      >
        {props.label}
        <span aria-hidden="true">▾</span>
      </button>
      <Show when={props.open}>
        <div class="tool-menu-pop" role="menu">
          <For each={props.items}>
            {(item) => (
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  props.onPick();
                  item.run();
                }}
              >
                {item.label}
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

function ToolBtn(props: {
  icon: IconName;
  label: string;
  showLabel: boolean;
  iconSize: number;
  title?: string;
  onClick: () => void;
  disabled?: boolean;
  ready?: boolean;
}) {
  return (
    <button
      class="tool-btn"
      classList={{ ready: !!props.ready && !props.disabled, labeled: props.showLabel }}
      type="button"
      title={props.title ?? props.label}
      aria-label={props.label}
      disabled={props.disabled}
      aria-disabled={props.disabled ? "true" : undefined}
      onClick={props.onClick}
    >
      <Icon name={props.icon} size={props.iconSize} />
      {/* Always in DOM so overflow probes can toggle .labeled without remounting. */}
      <span class="tool-label">{props.label}</span>
    </button>
  );
}
