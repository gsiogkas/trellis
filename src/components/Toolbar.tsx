import { Show } from "solid-js";
import { rpc } from "../api";
import { branchLabel } from "../format";
import { Icon, type IconName } from "../icons";
import {
  ask,
  draftMessage,
  openTerminal,
  refresh,
  runOp,
  setDialog,
  setPullMode,
  setState,
  state,
  toggleTheme,
} from "../store";
import type { PullMode } from "../types";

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
  const canUndo = () => (state.commits?.length ?? 0) > 0;
  const showLabels = () => state.toolbarSize !== "compact";
  const iconSize = () => (state.toolbarSize === "large" ? 22 : state.toolbarSize === "comfortable" ? 18 : 18);

  return (
    <header class="toolbar" role="toolbar" aria-label="Repository actions">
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
          ready={canPush()}
          disabled={!canPush()}
          onClick={() =>
            void runOp(publish() ? "Publishing" : "Pushing", () =>
              rpc("push", { repo: state.repo, setUpstream: publish() }),
            )
          }
        />
        <span class="toolbar-sep" aria-hidden="true" />
        <ToolBtn
          icon="stash"
          label="Stash"
          showLabel={showLabels()}
          iconSize={iconSize()}
          title={canStash() ? "Stash working-tree changes" : "No local changes to stash"}
          ready={canStash()}
          disabled={!canStash()}
          onClick={() => void runOp("Stashing", () => rpc("stashPush", { repo: state.repo, includeUntracked: false }))}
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
      </div>

      <div class="toolbar-group toolbar-end">
        <ToolBtn icon="open" label="Open" showLabel={showLabels()} iconSize={iconSize()} title="Open another repository" ready onClick={() => setDialog({ type: "open" })} />
        <ToolBtn icon="console" label="Terminal" showLabel={showLabels()} iconSize={iconSize()} title="Open the command runner" ready onClick={() => openTerminal()} />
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
          title={canUndo() ? "Soft-reset the latest commit" : "No commit to undo"}
          ready={canUndo()}
          disabled={!canUndo()}
          onClick={() =>
            ask({
              title: "Undo the last commit?",
              body: "The latest commit is removed and its changes stay staged. This does not change the remote.",
              label: "Undo commit",
              danger: true,
              run: () => runOp("Undoing commit", () => rpc("undoLastCommit", { repo: state.repo })),
            })
          }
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
