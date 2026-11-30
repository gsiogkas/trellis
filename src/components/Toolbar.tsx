import { Show } from "solid-js";
import { rpc } from "../api";
import { branchLabel } from "../format";
import { Icon, type IconName } from "../icons";
import { ask, draftMessage, openTerminal, refresh, runOp, setDialog, setState, state, toggleTheme } from "../store";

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

  return (
    <header class="ribbon" role="toolbar" aria-label="Repository actions">
      <div class="ribbon-group">
        <RibbonAction
          icon="fetch"
          label="Fetch"
          title={canFetch() ? "Fetch and prune remotes" : "Add a remote to enable Fetch"}
          ready={canFetch()}
          disabled={!canFetch()}
          onClick={() => void runOp("Fetching", () => rpc("fetch", { repo: state.repo }))}
        />
        <RibbonAction
          icon="pull"
          label="Pull"
          title={canPull() ? "Pull into the current branch" : "Set an upstream to enable Pull"}
          ready={canPull()}
          disabled={!canPull()}
          onClick={() => void runOp("Pulling", () => rpc("pull", { repo: state.repo }))}
        />
        <RibbonAction
          icon={publish() ? "publish" : "push"}
          label={publish() ? "Publish" : "Push"}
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
        <RibbonAction
          icon="stash"
          label="Stash"
          title={canStash() ? "Stash working-tree changes" : "No local changes to stash"}
          ready={canStash()}
          disabled={!canStash()}
          onClick={() => void runOp("Stashing", () => rpc("stashPush", { repo: state.repo, includeUntracked: false }))}
        />
        <RibbonAction
          icon="stashPop"
          label="Pop"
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
        <RibbonAction
          icon="history"
          label="Stashes"
          title={hasStashes() ? `Browse ${state.stashes.length} stash(es)` : "Open the Stashes view"}
          ready={hasStashes()}
          onClick={() => setState("sidebar", "stashes")}
        />
      </div>

      <div class="ribbon-divider" aria-hidden="true" />

      <div class="ribbon-context">
        <div class="ribbon-repo">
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
        <RibbonAction
          icon="branchPlus"
          label="New Branch"
          title="Create a branch"
          ready
          onClick={() => setDialog({ type: "branch" })}
        />
      </div>

      <div class="ribbon-divider" aria-hidden="true" />

      <div class="ribbon-group ribbon-end">
        <RibbonAction icon="open" label="Open" title="Open another repository" ready onClick={() => setDialog({ type: "open" })} />
        <RibbonAction icon="console" label="Terminal" title="Open the minimal terminal frame" ready onClick={() => openTerminal()} />
        <RibbonAction icon="commands" label="Commands" title="Command palette (Ctrl+K)" ready onClick={() => setState("palette", true)} />
        <RibbonAction
          icon="spark"
          label="Insight"
          title="Local briefing of branch, recent commits, and dirtiness"
          ready
          onClick={() => void draftMessage("heuristic", "insight")}
        />
        <RibbonAction
          icon="appearance"
          label="Theme"
          title={`Theme · ${state.theme} (click to cycle)`}
          ready
          onClick={toggleTheme}
        />
        <RibbonAction icon="refresh" label="Refresh" title="Reload workspace" ready onClick={() => void refresh()} />
        <RibbonAction
          icon="undo"
          label="Undo"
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

function RibbonAction(props: {
  icon: IconName;
  label: string;
  title?: string;
  onClick: () => void;
  disabled?: boolean;
  ready?: boolean;
}) {
  return (
    <button
      class="ribbon-btn"
      classList={{ ready: !!props.ready && !props.disabled }}
      type="button"
      title={props.title ?? props.label}
      disabled={props.disabled}
      aria-disabled={props.disabled ? "true" : undefined}
      onClick={props.onClick}
    >
      <Icon name={props.icon} size={22} />
      <span>{props.label}</span>
    </button>
  );
}
