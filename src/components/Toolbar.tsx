import { Show } from "solid-js";
import { rpc } from "../api";
import { branchLabel } from "../format";
import { Icon, type IconName } from "../icons";
import { ask, draftMessage, openTerminal, refresh, runOp, setDialog, setState, state, toggleTheme } from "../store";

export function Toolbar() {
  const label = () => branchLabel(state.summary?.branch ?? null, !!state.summary?.detached, state.summary?.headShort ?? null);
  const publish = () => !state.summary?.upstream && !state.summary?.detached;

  return (
    <header class="ribbon" role="toolbar" aria-label="Repository actions">
      <div class="ribbon-group">
        <RibbonAction
          icon="fetch"
          label="Fetch"
          title="Fetch and prune remotes"
          onClick={() => void runOp("Fetching", () => rpc("fetch", { repo: state.repo }))}
        />
        <RibbonAction
          icon="pull"
          label="Pull"
          title="Pull into the current branch"
          onClick={() => void runOp("Pulling", () => rpc("pull", { repo: state.repo }))}
        />
        <RibbonAction
          icon={publish() ? "publish" : "push"}
          label={publish() ? "Publish" : "Push"}
          title={publish() ? "Push and set upstream" : "Push to upstream"}
          onClick={() =>
            void runOp(publish() ? "Publishing" : "Pushing", () =>
              rpc("push", { repo: state.repo, setUpstream: publish() }),
            )
          }
        />
        <RibbonAction
          icon="stash"
          label="Stash"
          title="Stash working-tree changes"
          onClick={() => void runOp("Stashing", () => rpc("stashPush", { repo: state.repo, includeUntracked: false }))}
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
          onClick={() => setDialog({ type: "branch" })}
        />
      </div>

      <div class="ribbon-divider" aria-hidden="true" />

      <div class="ribbon-group ribbon-end">
        <RibbonAction icon="open" label="Open" title="Open another repository" onClick={() => setDialog({ type: "open" })} />
        <RibbonAction icon="console" label="Terminal" title="Open the minimal terminal frame" onClick={() => openTerminal()} />
        <RibbonAction icon="commands" label="Commands" title="Command palette (Ctrl+K)" onClick={() => setState("palette", true)} />
        <RibbonAction
          icon="spark"
          label="Insight"
          title="Local briefing of branch, recent commits, and dirtiness"
          onClick={() => void draftMessage("heuristic", "insight")}
        />
        <RibbonAction
          icon="appearance"
          label="Theme"
          title={`Theme · ${state.theme} (click to cycle)`}
          onClick={toggleTheme}
        />
        <RibbonAction icon="refresh" label="Refresh" title="Reload workspace" onClick={() => void refresh()} />
        <RibbonAction
          icon="undo"
          label="Undo"
          title="Soft-reset the latest commit"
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
}) {
  return (
    <button
      class="ribbon-btn"
      type="button"
      title={props.title ?? props.label}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <Icon name={props.icon} size={22} />
      <span>{props.label}</span>
    </button>
  );
}
