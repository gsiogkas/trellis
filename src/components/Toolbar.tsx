import { Show, createEffect, createSignal, onCleanup } from "solid-js";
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

/** Cap ribbon density by available width so labeled icons do not pile up. */
function fitToolbarSize(pref: ToolbarSize, width: number): ToolbarSize {
  if (width < 860) return "compact";
  if (width < 1180) return pref === "compact" ? "compact" : "comfortable";
  return pref;
}

const PULL_LABELS: Record<PullMode, string> = {
  default: "Pull",
  ff: "Pull (ff)",
  "ff-only": "Pull (ff-only)",
  rebase: "Pull (rebase)",
  fetch: "Fetch all",
};

export function Toolbar() {
  const label = () => branchLabel(state.summary?.branch ?? null, !!state.summary?.detached, state.summary?.headShort ?? null);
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
  const [ribbonEl, setRibbonEl] = createSignal<HTMLElement | undefined>();

  createEffect(() => {
    const pref = state.toolbarSize;
    const el = ribbonEl();
    if (!el || typeof ResizeObserver === "undefined") {
      setFit(pref);
      return;
    }
    const update = () => setFit(fitToolbarSize(pref, el.clientWidth));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    onCleanup(() => ro.disconnect());
  });

  createEffect(() => {
    document.documentElement.dataset.toolbarFit = fit();
  });

  onCleanup(() => {
    delete document.documentElement.dataset.toolbarFit;
  });

  const showLabels = () => fit() !== "compact";
  const iconSize = () => (fit() === "large" ? 22 : 18);

  return (
    <header
      class="toolbar"
      classList={{
        "fit-compact": fit() === "compact",
        "fit-comfortable": fit() === "comfortable",
        "fit-large": fit() === "large",
      }}
      role="toolbar"
      aria-label="Repository actions"
      ref={setRibbonEl}
    >
      <div class="toolbar-group">
        <ToolBtn
          icon="fetch"
          label="Fetch"
          showLabel={showLabels()}
          iconSize={iconSize()}
          title={canFetch() ? "Fetch and prune remotes" : "Add a remote to enable Fetch"}
          ready={canFetch()}
          disabled={!canFetch()}
          onClick={() => void runOp("Fetching", () => rpc("fetch", { repo: state.repo }))}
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
            onClick={() =>
              void runOp(state.pullMode === "fetch" ? "Fetching" : "Pulling", () =>
                rpc("pull", { repo: state.repo, mode: state.pullMode }),
              )
            }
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
            onClick={() =>
              void runOp(publish() ? "Publishing" : "Pushing", () =>
                rpc("push", {
                  repo: state.repo,
                  setUpstream: publish(),
                  force: false,
                  forceWithLease: false,
                  tags: false,
                }),
              )
            }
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

      <div class="toolbar-context">
        <div class="toolbar-repo">
          <span class="mark">Trellis</span>
          <strong title={state.summary?.path}>{state.summary?.name}</strong>
        </div>
        <button class="branch-pill" type="button" onClick={() => setState("sidebar", "branches")} title="Show branches">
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
          title={
            hasUpstream()
              ? `Diff ${state.summary?.upstream}…HEAD`
              : "No upstream configured"
          }
          ready={
            hasUpstream() && ((state.summary?.ahead ?? 0) > 0 || (state.summary?.behind ?? 0) > 0)
          }
          disabled={
            !hasUpstream() || ((state.summary?.ahead ?? 0) === 0 && (state.summary?.behind ?? 0) === 0)
          }
          onClick={() => void openUpstreamDiff()}
        />
      </div>

      <div class="toolbar-group toolbar-end">
        <ToolBtn icon="open" label="Open" showLabel={showLabels()} iconSize={iconSize()} title="Open another repository" ready onClick={() => setDialog({ type: "open" })} />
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
        <ToolBtn icon="commands" label="Commands" showLabel={showLabels()} iconSize={iconSize()} title="Command palette (Ctrl+K)" ready onClick={() => setState("palette", true)} />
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
        <ToolBtn icon="refresh" label="Refresh" showLabel={showLabels()} iconSize={iconSize()} title="Reload workspace" ready onClick={() => void refresh()} />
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
          onClick={() => {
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
          }}
        />
        <ToolBtn
          icon="redo"
          label="Redo"
          showLabel={showLabels()}
          iconSize={iconSize()}
          title={canRedo() ? `Redo · ${state.redoStack[state.redoStack.length - 1]?.label}` : "Nothing to redo"}
          ready={canRedo()}
          disabled={!canRedo()}
          onClick={() => void performRedo()}
        />
      </div>
    </header>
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
      <Show when={props.showLabel}>
        <span>{props.label}</span>
      </Show>
    </button>
  );
}
