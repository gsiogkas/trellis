import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { errorText, isTauri, pickDirectory, rpc, setCredentialPrompt } from "../api";
import type { CredentialRequest, Credentials } from "../auth";
import { defaultKeybindings, loadKeybindings, saveKeybindings, type Keybindings } from "../keybindings";
import {
  applyProfile,
  ask,
  chooseGitEngine,
  clearQuery,
  commitNow,
  confirm,
  deleteProfile,
  dialog,
  discardPaths,
  draftMessage,
  loadAssistMeta,
  loadGitEngine,
  loadLfs,
  loadWorktrees,
  openEditor,
  openRepo,
  openTerminal,
  openTimeline,
  openUpstreamDiff,
  setBeginnerTips,
  setEditorPlacement,
  setPullMode,
  setToolbarSize,
  refresh,
  restoreSnapshot,
  runOp,
  saveAssist,
  saveProfile,
  setConfirm,
  setDialog,
  setState,
  stageAllChanges,
  stagePaths,
  stashWorkingCopy,
  state,
  takeSnapshot,
  toast,
  toggleTheme,
  unstageAllChanges,
  unstagePaths,
} from "../store";
import type { PullMode, WorkProfile } from "../types";
import { checkForUpdate, installAvailableUpdate } from "../update";
import { ConflictMergeForm } from "./ConflictMerge";
import { EditorForm } from "./Editor";

interface Action {
  id: string;
  label: string;
  hint?: string;
  needsRepo?: boolean;
  run: () => void;
}

export function Overlays() {
  return (
    <>
      <Palette />
      <Confirm />
      <Dialogs />
      <CredentialPrompt />
      <Show when={state.toast}>
        {(item) => (
          <button class={"toast " + item().kind} type="button" onClick={() => setState("toast", null)}>
            {item().text}
          </button>
        )}
      </Show>
    </>
  );
}

function Palette() {
  const [active, setActive] = createSignal(0);
  const actions = createMemo(() => commands().filter((action) => action.label.toLowerCase().includes(state.paletteQuery.trim().toLowerCase())));
  createEffect(() => {
    state.paletteQuery;
    setActive(0);
  });
  return (
    <Show when={state.palette}>
      <div class="scrim" onClick={() => setState("palette", false)}>
        <div class="palette" role="dialog" aria-modal="true" aria-label="Commands" onClick={(event) => event.stopPropagation()}>
          <input
            placeholder="Type a command"
            value={state.paletteQuery}
            ref={(element) => queueMicrotask(() => element.focus())}
            onInput={(event) => setState("paletteQuery", event.currentTarget.value)}
            onKeyDown={(event) => {
              const list = actions();
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((value) => Math.min(list.length - 1, value + 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((value) => Math.max(0, value - 1));
              } else if (event.key === "Enter") {
                event.preventDefault();
                list[active()]?.run();
                setState({ palette: false, paletteQuery: "" });
              } else if (event.key === "Escape") {
                event.preventDefault();
                setState({ palette: false, paletteQuery: "" });
              }
            }}
          />
          <ul>
            <For each={actions()}>
              {(action, index) => (
                <li>
                  <button
                    type="button"
                    classList={{ selected: index() === active() }}
                    onMouseEnter={() => setActive(index())}
                    onClick={() => {
                      action.run();
                      setState({ palette: false, paletteQuery: "" });
                    }}
                  >
                    <span>{action.label}</span>
                    <Show when={action.hint}>
                      <kbd>{action.hint}</kbd>
                    </Show>
                  </button>
                </li>
              )}
            </For>
          </ul>
          <p class="hint">Quick Actions for selection · Ctrl+K · Ctrl+O open · Ctrl+Enter commit</p>
        </div>
      </div>
    </Show>
  );
}

function contextualActions(): Action[] {
  const actions: Action[] = [];
  const commit = state.commits.find((item) => item.hash === state.selectedCommit);
  if (commit) {
    const short = commit.short;
    actions.push(
      {
        id: "ctx-cherry",
        label: `Cherry-pick ${short}`,
        needsRepo: true,
        run: () =>
          ask({
            title: "Cherry-pick this commit?",
            body: `${commit.short} — ${commit.subject}`,
            label: "Cherry-pick",
            run: () => runOp("Cherry-picking", () => rpc("cherryPick", { repo: state.repo, rev: commit.hash })),
          }),
      },
      {
        id: "ctx-branch",
        label: `New branch at ${short}`,
        needsRepo: true,
        run: () => setDialog({ type: "branch" }),
      },
      {
        id: "ctx-checkout",
        label: `Check out ${short}`,
        needsRepo: true,
        run: () =>
          ask({
            title: "Check out this commit?",
            body: "HEAD becomes detached.",
            label: "Check out",
            run: () => runOp("Checking out", () => rpc("detach", { repo: state.repo, rev: commit.hash })),
          }),
      },
      {
        id: "ctx-rebase",
        label: `Rebase onto ${short}`,
        needsRepo: true,
        run: () => setDialog({ type: "rebase", onto: commit.hash }),
      },
    );
  }

  const path = state.selectedPath;
  if (path) {
    const change = state.status?.files.find((file) => file.path === path);
    actions.push({
      id: "ctx-edit",
      label: `Edit ${path}`,
      needsRepo: true,
      run: () => openEditor(path),
    });
    if (change && !change.conflicted) {
      if (change.unstaged || change.untracked) {
        actions.push({
          id: "ctx-stage",
          label: `Stage ${path}`,
          needsRepo: true,
          run: () => void stagePaths([path]),
        });
      }
      if (change.staged) {
        actions.push({
          id: "ctx-unstage",
          label: `Unstage ${path}`,
          needsRepo: true,
          run: () => void unstagePaths([path]),
        });
      }
      if (change.unstaged || change.staged) {
        actions.push({
          id: "ctx-discard",
          label: `Discard ${path}`,
          needsRepo: true,
          run: () =>
            ask({
              title: `Discard changes to ${path}?`,
              body: "Uncommitted work in this path is parked so Undo can restore it.",
              label: "Discard",
              danger: true,
              run: () => discardPaths([path]),
            }),
        });
      }
    }
  }

  const branch = state.summary?.branch;
  if (branch && !state.summary?.detached) {
    actions.push({
      id: "ctx-publish",
      label: `Publish ${branch}`,
      needsRepo: true,
      run: () => void runOp("Publishing", () => rpc("push", { repo: state.repo, setUpstream: true })),
    });
  }

  const snapshots = state.stashes.filter((stash) => stash.message.startsWith("trellis-snapshot:"));
  if (snapshots[0]) {
    actions.push({
      id: "ctx-restore-snap",
      label: "Restore latest snapshot",
      needsRepo: true,
      run: () => void restoreSnapshot(snapshots[0]!.index),
    });
  }

  return actions;
}

function commands(): Action[] {
  const repo = !!state.repo;
  const all: Action[] = [
    ...contextualActions(),
    { id: "open", label: "Open repository", hint: "Ctrl+O", run: () => setDialog({ type: "open" }) },
    { id: "clone", label: "Clone repository", run: () => setDialog({ type: "clone" }) },
    { id: "init", label: "Initialize repository", run: () => setDialog({ type: "init" }) },
    { id: "theme", label: `Next theme (now ${state.theme})`, run: toggleTheme },
    { id: "update", label: "Check for updates", run: () => void promptUpdate() },
    { id: "refresh", label: "Refresh", needsRepo: true, run: () => void refresh() },
    { id: "fetch", label: "Fetch", needsRepo: true, run: () => void runOp("Fetching", () => rpc("fetch", { repo: state.repo })) },
    { id: "pull", label: "Pull", needsRepo: true, run: () => void runOp("Pulling", () => rpc("pull", { repo: state.repo })) },
    { id: "push", label: "Push", needsRepo: true, run: () => void runOp("Pushing", () => rpc("push", { repo: state.repo, setUpstream: false })) },
    { id: "publish", label: "Publish branch", needsRepo: true, run: () => void runOp("Publishing", () => rpc("push", { repo: state.repo, setUpstream: true })) },
    { id: "stage", label: "Stage all changes", needsRepo: true, run: () => void stageAllChanges() },
    { id: "unstage", label: "Unstage all", needsRepo: true, run: () => void unstageAllChanges() },
    { id: "commit", label: "Commit", hint: "Ctrl+Enter", needsRepo: true, run: () => void commitNow() },
    { id: "branch", label: "Create branch", needsRepo: true, run: () => setDialog({ type: "branch" }) },
    {
      id: "diff-upstream",
      label: "Diff vs upstream",
      needsRepo: true,
      run: () => void openUpstreamDiff(),
    },
    { id: "worktree", label: "Add worktree", needsRepo: true, run: () => setDialog({ type: "worktree" }) },
    { id: "tag", label: "Create tag", needsRepo: true, run: () => setDialog({ type: "tag" }) },
    { id: "edit", label: "Edit file", needsRepo: true, run: () => openEditor(state.selectedPath ?? undefined) },
    { id: "terminal", label: "Open terminal", needsRepo: true, run: () => openTerminal() },
    { id: "timeline", label: "Open history timeline", needsRepo: true, run: () => openTimeline() },
    {
      id: "editor-place",
      label: state.editorPlacement === "frame" ? "Open editor in modal" : "Open editor in frame",
      run: () => setEditorPlacement(state.editorPlacement === "frame" ? "modal" : "frame"),
    },
    {
      id: "rebase",
      label: "Interactive rebase",
      needsRepo: true,
      run: () => setDialog({ type: "rebase", onto: state.selectedCommit ?? undefined }),
    },
    {
      id: "bisect",
      label: "Start bisect",
      needsRepo: true,
      run: () => setDialog({ type: "bisect" }),
    },
    {
      id: "stash",
      label: "Stash changes",
      needsRepo: true,
      run: () => void stashWorkingCopy(false),
    },
    {
      id: "stash-untracked",
      label: "Stash including untracked",
      needsRepo: true,
      run: () => void stashWorkingCopy(true),
    },
    {
      id: "snapshot",
      label: "Take WIP snapshot",
      needsRepo: true,
      run: () => void takeSnapshot(),
    },
    {
      id: "stash-pop",
      label: "Pop latest stash",
      needsRepo: true,
      run: () =>
        ask({
          title: "Pop the latest stash?",
          body: "Applies stash@{0} and removes it.",
          label: "Pop stash",
          run: () => runOp("Popping stash", () => rpc("stashPop", { repo: state.repo, index: 0 })),
        }),
    },
    {
      id: "stashes",
      label: "Show stashes / snapshots",
      needsRepo: true,
      run: () => setState("sidebar", "stashes"),
    },
    { id: "scope", label: state.logAll ? "Show current branch only" : "Show all branches", needsRepo: true, run: () => { setState("logAll", !state.logAll); void refresh(); } },
    { id: "draft", label: "Draft commit message", needsRepo: true, run: () => void draftMessage("heuristic", "commit") },
    { id: "explain", label: "Explain changes", needsRepo: true, run: () => void draftMessage("heuristic", "explain") },
    { id: "insight", label: "Repository insight", needsRepo: true, run: () => void draftMessage("heuristic", "insight") },
    { id: "model", label: "Ask the configured model", needsRepo: true, run: () => void draftMessage("openai", "commit") },
    { id: "settings", label: "Settings", run: () => setDialog({ type: "settings" }) },
    { id: "profiles", label: "Work profiles", needsRepo: true, run: () => setDialog({ type: "profiles" }) },
    { id: "push-opts", label: "Push options…", needsRepo: true, run: () => setDialog({ type: "push" }) },
    { id: "git-engine", label: "Git engine (system / libgit)", run: () => setDialog({ type: "gitEngine" }) },
    { id: "prs", label: "Pull requests", needsRepo: true, run: () => setDialog({ type: "pullRequests" }) },
    { id: "sparse", label: "Sparse checkout", needsRepo: true, run: () => setDialog({ type: "sparse" }) },
    {
      id: "undo",
      label: "Undo last commit",
      needsRepo: true,
      run: () =>
        ask({
          title: "Undo the last commit?",
          body: "The latest commit is removed and its changes stay staged.",
          label: "Undo commit",
          danger: true,
          run: () => runOp("Undoing commit", () => rpc("undoLastCommit", { repo: state.repo })),
        }),
    },
    { id: "clear", label: "Clear history filter", needsRepo: true, run: clearQuery },
  ];
  return all.filter((action) => repo || !action.needsRepo);
}

function Confirm() {
  return (
    <Show when={confirm()}>
      {(request) => (
        <div
          class="scrim"
          onClick={() => {
            const cancel = request().onCancel;
            setConfirm(null);
            if (cancel) void cancel();
          }}
        >
          <div class="modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <h2>{request().title}</h2>
            <p class="confirm-body">{request().body}</p>
            <div class="modal-actions">
              <button
                class="btn"
                type="button"
                onClick={() => {
                  const cancel = request().onCancel;
                  setConfirm(null);
                  if (cancel) void cancel();
                }}
              >
                {request().cancelLabel ?? "Cancel"}
              </button>
              <button
                class={"btn " + (request().danger ? "danger" : "primary")}
                type="button"
                onClick={() => {
                  const run = request().run;
                  setConfirm(null);
                  void run();
                }}
              >
                {request().label}
              </button>
            </div>
          </div>
        </div>
      )}
    </Show>
  );
}

/** Login form for a refused fetch / pull / push / clone; sits above any open dialog. */
function CredentialPrompt() {
  const [request, setRequest] = createSignal<{ ask: CredentialRequest; done: (answer: Credentials | null) => void } | null>(
    null,
  );
  const [username, setUsername] = createSignal("");
  const [secret, setSecret] = createSignal("");
  onMount(() => {
    setCredentialPrompt(
      (ask) =>
        new Promise((resolve) => {
          setSecret("");
          setRequest({ ask, done: resolve });
        }),
    );
    onCleanup(() => setCredentialPrompt(null));
  });
  const finish = (answer: Credentials | null) => {
    const current = request();
    setRequest(null);
    setSecret("");
    current?.done(answer);
  };
  return (
    <Show when={request()}>
      {(current) => (
        <div class="scrim credential-scrim" onClick={() => finish(null)}>
          <form
            class="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="credential-title"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === "Escape") finish(null);
            }}
            onSubmit={(event) => {
              event.preventDefault();
              finish({ username: username().trim(), password: secret(), passphrase: secret() });
            }}
          >
            <h2 id="credential-title">{current().ask.kind === "ssh" ? "SSH key passphrase" : "Sign in to the remote"}</h2>
            <Show when={current().ask.retry}>
              <p class="hint error-text">Those credentials were not accepted. Try again.</p>
            </Show>
            <p class="hint">
              {current().ask.kind === "ssh"
                ? "The SSH key is locked and no agent holds it. Enter its passphrase (or the account password) for this operation."
                : "The remote needs a login. For GitHub, GitLab and most hosts use a personal access token as the password."}{" "}
              Used for this operation only; Trellis does not store it. A configured Git credential helper may save it.
            </p>
            <Show when={current().ask.kind === "https"}>
              <label>
                Username
                <input
                  name="username"
                  autocomplete="username"
                  value={username()}
                  ref={(element) => queueMicrotask(() => element.focus())}
                  onInput={(event) => setUsername(event.currentTarget.value)}
                />
              </label>
            </Show>
            <label>
              {current().ask.kind === "ssh" ? "Passphrase" : "Password or token"}
              <input
                name="secret"
                type="password"
                autocomplete="current-password"
                value={secret()}
                ref={(element) => {
                  if (current().ask.kind === "ssh") queueMicrotask(() => element.focus());
                }}
                onInput={(event) => setSecret(event.currentTarget.value)}
              />
            </label>
            <details>
              <summary>Git said</summary>
              <pre class="credential-error">{current().ask.message}</pre>
            </details>
            <div class="modal-actions">
              <button class="btn" type="button" onClick={() => finish(null)}>
                Cancel
              </button>
              <button class="btn primary" type="submit">
                {current().ask.kind === "ssh" ? "Unlock" : "Sign in"}
              </button>
            </div>
          </form>
        </div>
      )}
    </Show>
  );
}

function Dialogs() {
  return (
    <Show when={dialog()}>
      {(current) => (
        <div class="scrim" onClick={() => setDialog(null)}>
          <div
            class="modal"
            classList={{
              "editor-modal": current().type === "editor",
              "rebase-modal": current().type === "rebase",
              "conflict-modal": current().type === "conflict",
            }}
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <Show when={current().type === "open"}>
              <PathForm title="Open repository" label="Folder" submit="Open" onSubmit={openRepo} browse />
            </Show>
            <Show when={current().type === "init"}>
              <PathForm
                title="Initialize a repository"
                label="Folder"
                submit="Create"
                initial={initPath(current())}
                browse
                onSubmit={(path) => start("Initializing", () => rpc<string>("init", { path }))}
              />
            </Show>
            <Show when={current().type === "clone"}>
              <CloneForm />
            </Show>
            <Show when={current().type === "branch"}>
              <BranchForm />
            </Show>
            <Show when={current().type === "renameBranch"}>
              <RenameBranchForm name={renameBranchName(current())} />
            </Show>
            <Show when={current().type === "tag"}>
              <TagForm />
            </Show>
            <Show when={current().type === "explain"}>
              <h2>What changed</h2>
              <p class="explain">{state.assistText}</p>
              <div class="modal-actions">
                <button class="btn primary" type="button" onClick={() => setDialog(null)}>
                  Close
                </button>
              </div>
            </Show>
            <Show when={current().type === "settings"}>
              <SettingsForm />
            </Show>
            <Show when={current().type === "gitEngine"}>
              <GitEngineForm />
            </Show>
            <Show when={current().type === "pullRequests"}>
              <PullRequestsForm />
            </Show>
            <Show when={current().type === "sparse"}>
              <SparseForm />
            </Show>
            <Show when={current().type === "worktree"}>
              <WorktreeForm />
            </Show>
            <Show when={current().type === "editor"}>
              <EditorForm path={editorPath(current())} framed={false} />
            </Show>
            <Show when={current().type === "rebase"}>
              <RebaseForm onto={rebaseOnto(current())} />
            </Show>
            <Show when={current().type === "bisect"}>
              <BisectForm />
            </Show>
            <Show when={current().type === "lfsTrack"}>
              <LfsTrackForm />
            </Show>
            <Show when={current().type === "push"}>
              <PushForm />
            </Show>
            <Show when={current().type === "conflict"}>
              <ConflictMergeForm path={conflictPath(current())} />
            </Show>
            <Show when={current().type === "profiles"}>
              <ProfilesForm />
            </Show>
            <Show when={current().type === "insight"}>
              <h2>Repository insight</h2>
              <p class="explain">{state.assistText}</p>
              <div class="modal-actions">
                <button class="btn" type="button" onClick={() => void draftMessage("openai", "insight")}>
                  Ask model
                </button>
                <button class="btn primary" type="button" onClick={() => setDialog(null)}>
                  Close
                </button>
              </div>
            </Show>
          </div>
        </div>
      )}
    </Show>
  );
}

function PathForm(props: {
  title: string;
  label: string;
  submit: string;
  browse?: boolean;
  initial?: string;
  onSubmit: (path: string) => Promise<void>;
}) {
  const [path, setPath] = createSignal(props.initial ?? "");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const input = event.currentTarget.querySelector("input");
        void props.onSubmit(input?.value ?? path());
      }}
    >
      <h2>{props.title}</h2>
      <label>
        {props.label}
        <input name="path" value={path()} onInput={(event) => setPath(event.currentTarget.value)} />
      </label>
      <div class="modal-actions">
        <Show when={props.browse}>
          <button
            class="btn"
            type="button"
            onClick={() =>
              void pickDirectory().then((picked) => {
                if (!picked) return;
                setPath(picked);
                void props.onSubmit(picked);
              })
            }
          >
            Browse
          </button>
        </Show>
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Cancel
        </button>
        <button class="btn primary" type="submit">
          {props.submit}
        </button>
      </div>
    </form>
  );
}

function CloneForm() {
  const [url, setUrl] = createSignal("");
  const [dest, setDest] = createSignal("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void start("Cloning", () => rpc<string>("clone", { url: url(), dest: dest() }));
      }}
    >
      <h2>Clone</h2>
      <label>
        URL
        <input value={url()} placeholder="https:// or git@host:path" onInput={(event) => setUrl(event.currentTarget.value)} />
      </label>
      <label>
        Destination folder
        <input value={dest()} onInput={(event) => setDest(event.currentTarget.value)} />
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Cancel
        </button>
        <button class="btn primary" type="submit">
          Clone
        </button>
      </div>
    </form>
  );
}

function BranchForm() {
  const [name, setName] = createSignal("");
  const [checkout, setCheckout] = createSignal(true);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setDialog(null);
        void runOp("Creating branch", () =>
          rpc("createBranch", {
            repo: state.repo,
            name: name(),
            checkout: checkout(),
            from: state.selectedCommit,
          }),
        );
      }}
    >
      <h2>New branch</h2>
      <Show when={state.selectedCommit}>
        <p class="hint">Starts at {state.selectedCommit?.slice(0, 7)} (selected commit).</p>
      </Show>
      <label>
        Name
        <input value={name()} onInput={(event) => setName(event.currentTarget.value)} />
      </label>
      <label class="check">
        <input type="checkbox" checked={checkout()} onChange={(event) => setCheckout(event.currentTarget.checked)} />
        Switch to it
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Cancel
        </button>
        <button class="btn primary" type="submit">
          Create
        </button>
      </div>
    </form>
  );
}

function RenameBranchForm(props: { name: string }) {
  const [name, setName] = createSignal(props.name);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const next = name().trim();
        if (!next || next === props.name) {
          setDialog(null);
          return;
        }
        setDialog(null);
        void runOp("Renaming branch", () =>
          rpc("renameBranch", { repo: state.repo, oldName: props.name, newName: next }),
        );
      }}
    >
      <h2>Rename branch</h2>
      <p class="hint">
        Renames <span class="mono">{props.name}</span>
        {props.name === state.summary?.branch ? " (current branch)" : ""}.
      </p>
      <label>
        New name
        <input value={name()} onInput={(event) => setName(event.currentTarget.value)} />
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Cancel
        </button>
        <button class="btn primary" type="submit">
          Rename
        </button>
      </div>
    </form>
  );
}

function TagForm() {
  const [name, setName] = createSignal("");
  const [message, setMessage] = createSignal("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setDialog(null);
        void runOp("Creating tag", () => rpc("createTag", { repo: state.repo, name: name(), message: message(), rev: state.selectedCommit }));
      }}
    >
      <h2>New tag</h2>
      <label>
        Name
        <input value={name()} onInput={(event) => setName(event.currentTarget.value)} />
      </label>
      <label>
        Annotation
        <input value={message()} placeholder="Optional. Empty creates a lightweight tag." onInput={(event) => setMessage(event.currentTarget.value)} />
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Cancel
        </button>
        <button class="btn primary" type="submit">
          Tag
        </button>
      </div>
    </form>
  );
}

function WorktreeForm() {
  const [path, setPath] = createSignal("");
  const [branch, setBranch] = createSignal("");
  const [createBranch, setCreateBranch] = createSignal(true);
  const suggested = () => {
    const base = state.repo ?? "";
    const name = branch().trim() || "worktree";
    if (!base) return "";
    const parent = base.replace(/\/$/, "").split("/").slice(0, -1).join("/") || base;
    return `${parent}/${name}`;
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const folder = (form.querySelector('input[name="path"]') as HTMLInputElement | null)?.value || path() || suggested();
        const name = (form.querySelector('input[name="branch"]') as HTMLInputElement | null)?.value || branch();
        setDialog(null);
        void runOp("Adding worktree", () =>
          rpc("addWorktree", {
            repo: state.repo,
            path: folder,
            branch: name || null,
            createBranch: createBranch(),
          }),
        ).then(() => loadWorktrees());
      }}
    >
      <h2>New worktree</h2>
      <p class="hint">Creates a linked checkout, usually as a sibling folder. Prefer an absolute path.</p>
      <label>
        Branch name
        <input
          name="branch"
          value={branch()}
          placeholder="feature/name"
          onInput={(event) => {
            setBranch(event.currentTarget.value);
            if (!path()) setPath(suggested());
          }}
        />
      </label>
      <label>
        Folder
        <input name="path" value={path() || suggested()} onInput={(event) => setPath(event.currentTarget.value)} />
      </label>
      <label class="check">
        <input type="checkbox" checked={createBranch()} onChange={(event) => setCreateBranch(event.currentTarget.checked)} />
        Create the branch if it does not exist
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Cancel
        </button>
        <button class="btn primary" type="submit">
          Add worktree
        </button>
      </div>
    </form>
  );
}

async function promptUpdate() {
  if (!isTauri()) {
    toast("Updates are only available in the desktop app");
    return;
  }
  setState("busy", "Checking for updates");
  try {
    const result = await checkForUpdate();
    if (result.kind === "upToDate") {
      toast("You are on the latest version");
      return;
    }
    if (result.kind === "error") {
      toast(result.message, "error");
      return;
    }
    if (result.kind === "unsupported") {
      toast("Updates are only available in the desktop app");
      return;
    }
    ask({
      title: `Update to ${result.version}?`,
      body: result.notes?.trim() || "Download and install this update, then Trellis will restart.",
      label: "Install and restart",
      run: async () => {
        setState("busy", "Installing update");
        const installed = await installAvailableUpdate();
        if (installed.kind === "error") toast(installed.message, "error");
      },
    });
  } finally {
    setState("busy", null);
  }
}

function PullRequestsForm() {
  const [prs, setPrs] = createSignal<import("../types").PullRequest[]>([]);
  const [detail, setDetail] = createSignal("Loading…");
  const [title, setTitle] = createSignal("");
  const [body, setBody] = createSignal("");
  const [base, setBase] = createSignal("main");
  const [draft, setDraft] = createSignal(false);
  const [checks, setChecks] = createSignal<import("../types").PrCheck[]>([]);
  const [selectedPr, setSelectedPr] = createSignal<number | null>(null);
  async function reload() {
    if (!state.repo) return;
    try {
      const status = await rpc<import("../types").ForgeStatus>("forgeStatus", {});
      setDetail(status.detail);
      if (!status.ghAvailable) {
        setPrs([]);
        return;
      }
      const list = await rpc<import("../types").PullRequest[]>("listPrs", { repo: state.repo, limit: 20 });
      setPrs(list);
      setState("pullRequests", list);
    } catch (error) {
      setDetail(errorText(error));
      setPrs([]);
    }
  }
  async function loadChecks(number: number) {
    if (!state.repo) return;
    setSelectedPr(number);
    try {
      setChecks(await rpc<import("../types").PrCheck[]>("prChecks", { repo: state.repo, number }));
    } catch {
      setChecks([]);
    }
  }
  onMount(() => void reload());
  return (
    <div>
      <h2>Pull requests</h2>
      <p class="hint">{detail()}</p>
      <ul class="recent">
        <For each={prs()}>
          {(pr) => (
            <li>
              <button
                type="button"
                onClick={() => {
                  void loadChecks(pr.number);
                  window.open(pr.url, "_blank", "noopener,noreferrer");
                }}
              >
                <strong>
                  #{pr.number} {pr.title}
                </strong>
                <span>
                  {pr.headRefName} → {pr.baseRefName}
                  {pr.isDraft ? " · draft" : ""} · {pr.author}
                </span>
              </button>
              <button class="mini" type="button" onClick={() => void loadChecks(pr.number)}>
                CI
              </button>
            </li>
          )}
        </For>
      </ul>
      <Show when={selectedPr() != null}>
        <h3>Checks · #{selectedPr()}</h3>
        <Show when={checks().length > 0} fallback={<p class="hint">No checks reported (or none yet).</p>}>
          <ul class="recent">
            <For each={checks()}>
              {(check) => (
                <li>
                  <strong>{check.name}</strong>
                  <span>
                    {check.bucket || check.state}
                    {check.link ? ` · ${check.link}` : ""}
                  </span>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>
      <h3>Create</h3>
      <p class="hint">Paste a PR template into the body if the repo uses one (`.github/pull_request_template.md`).</p>
      <label>
        Title
        <input value={title()} onInput={(e) => setTitle(e.currentTarget.value)} />
      </label>
      <label>
        Base branch
        <input value={base()} onInput={(e) => setBase(e.currentTarget.value)} />
      </label>
      <label>
        Body
        <textarea rows={3} value={body()} onInput={(e) => setBody(e.currentTarget.value)} />
      </label>
      <label class="check">
        <input type="checkbox" checked={draft()} onChange={(e) => setDraft(e.currentTarget.checked)} /> Draft
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Close
        </button>
        <button
          class="btn primary"
          type="button"
          disabled={!state.repo || !title().trim()}
          onClick={() =>
            void runOp("Creating PR", async () => {
              const pr = await rpc<import("../types").PullRequest>("createPr", {
                repo: state.repo,
                title: title(),
                body: body(),
                base: base(),
                draft: draft(),
              });
              await reload();
              return pr.url || `PR #${pr.number}`;
            }).catch((error) => toast(errorText(error), "error"))
          }
        >
          Create PR
        </button>
      </div>
    </div>
  );
}

function SparseForm() {
  const [enabled, setEnabled] = createSignal(false);
  const [cone, setCone] = createSignal(true);
  const [patterns, setPatterns] = createSignal("src\n");
  async function reload() {
    if (!state.repo) return;
    const st = await rpc<import("../types").SparseStatus>("sparseStatus", { repo: state.repo });
    setEnabled(st.enabled);
    setCone(st.cone);
    setPatterns(st.patterns.join("\n") + (st.patterns.length ? "\n" : ""));
  }
  onMount(() => void reload().catch((e) => toast(errorText(e), "error")));
  return (
    <div>
      <h2>Sparse checkout</h2>
      <p class="hint">Limit the worktree to selected paths (system Git). Cone mode is recommended.</p>
      <p class="hint">{enabled() ? "Sparse checkout is enabled." : "Sparse checkout is off."}</p>
      <label class="check">
        <input type="checkbox" checked={cone()} onChange={(e) => setCone(e.currentTarget.checked)} /> Cone mode
      </label>
      <label>
        Patterns (one per line)
        <textarea rows={5} value={patterns()} onInput={(e) => setPatterns(e.currentTarget.value)} />
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Close
        </button>
        <button
          class="btn"
          type="button"
          onClick={() =>
            void runOp("Disabling sparse", async () => {
              await rpc("sparseDisable", { repo: state.repo });
              await reload();
              return "sparse checkout disabled";
            })
          }
        >
          Disable
        </button>
        <button
          class="btn primary"
          type="button"
          onClick={() =>
            void runOp("Updating sparse", async () => {
              await rpc("sparseInit", { repo: state.repo, cone: cone() });
              const list = patterns()
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean);
              await rpc("sparseSet", { repo: state.repo, patterns: list });
              await reload();
              return "sparse checkout updated";
            }).catch((e) => toast(errorText(e), "error"))
          }
        >
          Apply
        </button>
      </div>
    </div>
  );
}

function GitEngineForm() {
  const status = () => state.gitEngine;
  return (
    <div>
      <h2>Git is not installed</h2>
      <p class="hint">
        {status()?.detail ||
          "Trellis prefers the system Git binary. Install Git, or use the built-in libgit engine for local work."}
      </p>
      <div class="modal-actions" style={{ "flex-wrap": "wrap", gap: "8px" }}>
        <button
          class="btn primary"
          type="button"
          onClick={() => {
            const url = status()?.installUrl || "https://git-scm.com/downloads";
            window.open(url, "_blank", "noopener,noreferrer");
          }}
        >
          Install Git
        </button>
        <button
          class="btn"
          type="button"
          onClick={() => void chooseGitEngine("libgit").catch((error) => toast(errorText(error), "error"))}
        >
          Use libgit
        </button>
        <button class="btn ghost" type="button" onClick={() => setDialog(null)}>
          Later
        </button>
      </div>
    </div>
  );
}

function SettingsForm() {
  const current = state.assistSettings;
  const [provider, setProvider] = createSignal(current?.provider ?? "heuristic");
  const [baseUrl, setBaseUrl] = createSignal(current?.baseUrl ?? "https://api.openai.com/v1");
  const [model, setModel] = createSignal(current?.model ?? "gpt-4o-mini");
  const [apiKeyEnv, setApiKeyEnv] = createSignal(current?.apiKeyEnv ?? "TRELLIS_AI_KEY");
  onMount(() => {
    void loadAssistMeta();
    void loadGitEngine();
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void saveAssist({ provider: provider(), baseUrl: baseUrl(), model: model(), apiKeyEnv: apiKeyEnv() }).catch((error) =>
          toast(errorText(error), "error"),
        );
      }}
    >
      <h2>Settings</h2>
      <p class="hint">Toolbar, editor placement, Git engine, and AI assistance. The local draft never leaves the machine.</p>
      <label>
        Toolbar size
        <select
          value={state.toolbarSize}
          title="Maximum ribbon density; the bar also shrinks automatically when the window is narrow"
          onChange={(event) => {
            const value = event.currentTarget.value;
            setToolbarSize(value === "compact" || value === "comfortable" ? value : "large");
          }}
        >
          <option value="compact">Compact (icons only)</option>
          <option value="comfortable">Comfortable (icons + labels)</option>
          <option value="large">Large ribbon (labeled icons)</option>
        </select>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={state.beginnerTips}
          onChange={(event) => setBeginnerTips(event.currentTarget.checked)}
        />
        Show beginner tips (?)
      </label>
      <p class="hint">Click the ? marks near key actions for short guidance and common pitfalls.</p>
      <label>
        Open files in
        <select
          value={state.editorPlacement}
          onChange={(event) => setEditorPlacement(event.currentTarget.value === "modal" ? "modal" : "frame")}
        >
          <option value="frame">Center frame (Diff / Blame / Edit / Terminal)</option>
          <option value="modal">Modal dialog</option>
        </select>
      </label>
      <label>
        Default pull strategy
        <select
          value={state.pullMode}
          onChange={(event) => setPullMode(event.currentTarget.value as PullMode)}
        >
          <option value="default">Pull (default)</option>
          <option value="ff">Pull (fast-forward if possible)</option>
          <option value="ff-only">Pull (fast-forward only)</option>
          <option value="rebase">Pull (rebase)</option>
          <option value="fetch">Fetch all</option>
        </select>
      </label>
      <h3>Git engine</h3>
      <p class="hint">{state.gitEngine?.detail || "Checking Git…"}</p>
      <label>
        Preferred engine
        <select
          value={state.gitEngine?.preferred ?? "system"}
          onChange={(event) => {
            const value = event.currentTarget.value === "libgit" ? "libgit" : "system";
            void chooseGitEngine(value).catch((error) => toast(errorText(error), "error"));
          }}
        >
          <option value="system" disabled={state.gitEngine?.systemGitAvailable === false}>
            System Git (default)
          </option>
          <option value="libgit">libgit2 (built-in)</option>
        </select>
      </label>
      <Show when={state.gitEngine && !state.gitEngine.systemGitAvailable}>
        <div class="row-actions" style={{ "margin-bottom": "12px" }}>
          <button
            class="btn"
            type="button"
            onClick={() => window.open(state.gitEngine?.installUrl || "https://git-scm.com/downloads", "_blank", "noopener,noreferrer")}
          >
            Install Git
          </button>
        </div>
      </Show>
      <h3>Commit signing</h3>
      <p class="hint">
        {state.summary?.gpgSign
          ? `Signing on (${state.summary.signingFormat || "gpg"}${state.summary.signingKey ? ` · ${state.summary.signingKey}` : ""})`
          : "Signing is off for new commits in this repo."}
      </p>
      <div class="row-actions" style={{ "margin-bottom": "12px" }}>
        <button
          class="btn"
          type="button"
          disabled={!state.repo}
          onClick={() =>
            void runOp("Updating signing", async () => {
              const summary = await rpc<import("../types").Summary>("setSigning", {
                repo: state.repo,
                enabled: true,
                format: "openpgp",
              });
              setState("summary", summary);
              return "commit signing enabled (openpgp)";
            })
          }
        >
          Enable GPG
        </button>
        <button
          class="btn"
          type="button"
          disabled={!state.repo}
          onClick={() =>
            void runOp("Updating signing", async () => {
              const summary = await rpc<import("../types").Summary>("setSigning", {
                repo: state.repo,
                enabled: true,
                format: "ssh",
              });
              setState("summary", summary);
              return "commit signing enabled (ssh)";
            })
          }
        >
          Enable SSH
        </button>
        <button
          class="btn"
          type="button"
          disabled={!state.repo}
          onClick={() =>
            void runOp("Updating signing", async () => {
              const summary = await rpc<import("../types").Summary>("setSigning", {
                repo: state.repo,
                enabled: false,
                format: "",
              });
              setState("summary", summary);
              return "commit signing disabled";
            })
          }
        >
          Disable
        </button>
      </div>
      <h3>Keybindings</h3>
      <p class="hint">Use mod for Ctrl/Cmd. Examples: mod+k, mod+shift+p, f5.</p>
      <KeybindingsFields />
      <Show when={isTauri()}>
        <h3>Desktop updates</h3>
        <p class="hint">Checks the published release feed and installs a signed build when one is newer.</p>
        <div class="row-actions" style={{ "margin-bottom": "12px" }}>
          <button class="btn" type="button" onClick={() => void promptUpdate()}>
            Check for updates
          </button>
        </div>
      </Show>
      <h3>AI assistance</h3>
      <label>
        Default provider
        <select value={provider()} onChange={(event) => setProvider(event.currentTarget.value)}>
          <option value="heuristic">Local draft</option>
          <option value="openai">OpenAI-compatible</option>
        </select>
      </label>
      <label>
        Base URL
        <input value={baseUrl()} onInput={(event) => setBaseUrl(event.currentTarget.value)} />
      </label>
      <label>
        Model
        <input value={model()} onInput={(event) => setModel(event.currentTarget.value)} />
      </label>
      <label>
        API key environment variable
        <input value={apiKeyEnv()} onInput={(event) => setApiKeyEnv(event.currentTarget.value)} />
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Cancel
        </button>
        <button class="btn primary" type="submit">
          Save
        </button>
      </div>
    </form>
  );
}

function KeybindingsFields() {
  const [bindings, setBindings] = createSignal<Keybindings>(loadKeybindings());
  const field = (key: keyof Keybindings, label: string) => (
    <label>
      {label}
      <input
        value={bindings()[key]}
        onInput={(e) => setBindings({ ...bindings(), [key]: e.currentTarget.value })}
      />
    </label>
  );
  return (
    <div>
      {field("palette", "Command palette")}
      {field("open", "Open repository")}
      {field("commit", "Commit")}
      {field("commitPush", "Commit and push")}
      {field("refresh", "Refresh")}
      {field("branch", "New branch")}
      {field("stash", "Stash")}
      {field("push", "Push options")}
      {field("fetch", "Fetch")}
      {field("undo", "Undo")}
      {field("redo", "Redo")}
      {field("openFolder", "Reveal folder")}
      {field("openTerminal", "System terminal")}
      {field("openEditor", "Open in VS Code")}
      <div class="row-actions" style={{ "margin-bottom": "12px" }}>
        <button
          class="btn"
          type="button"
          onClick={() => {
            saveKeybindings(bindings());
            toast("Keybindings saved — reload window to apply everywhere");
          }}
        >
          Save keybindings
        </button>
        <button
          class="btn"
          type="button"
          onClick={() => {
            const next = defaultKeybindings();
            setBindings(next);
            saveKeybindings(next);
            toast("Keybindings reset");
          }}
        >
          Reset
        </button>
      </div>
    </div>
  );
}

function conflictPath(request: { type: string; path?: string }) {
  return request.type === "conflict" ? request.path ?? "" : "";
}

function PushForm() {
  const publish = () => !state.summary?.upstream && !state.summary?.detached;
  const [setUpstream, setSetUpstream] = createSignal(publish());
  const [forceWithLease, setForceWithLease] = createSignal(false);
  const [force, setForce] = createSignal(false);
  const [tags, setTags] = createSignal(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!state.repo) return;
        if (force() || forceWithLease()) {
          ask({
            title: force() ? "Force push?" : "Force push with lease?",
            body: force()
              ? "Overwrites the remote branch even if others pushed. Prefer force-with-lease when possible."
              : "Updates the remote only if it still matches your last fetch. Safer than a bare force push.",
            label: force() ? "Force push" : "Force with lease",
            danger: true,
            run: async () => {
              await runOp("Pushing", () =>
                rpc("push", {
                  repo: state.repo,
                  setUpstream: setUpstream(),
                  force: force(),
                  forceWithLease: forceWithLease(),
                  tags: tags(),
                }),
              );
              setDialog(null);
            },
          });
          return;
        }
        setDialog(null);
        void runOp("Pushing", () =>
          rpc("push", {
            repo: state.repo,
            setUpstream: setUpstream(),
            force: false,
            forceWithLease: false,
            tags: tags(),
          }),
        );
      }}
    >
      <h2>Push options</h2>
      <p class="hint">Choose how this branch is published. Force options require confirmation.</p>
      <label class="check">
        <input type="checkbox" checked={setUpstream()} onChange={(e) => setSetUpstream(e.currentTarget.checked)} />
        Set upstream (-u)
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={forceWithLease()}
          onChange={(e) => {
            setForceWithLease(e.currentTarget.checked);
            if (e.currentTarget.checked) setForce(false);
          }}
        />
        Force with lease
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={force()}
          onChange={(e) => {
            setForce(e.currentTarget.checked);
            if (e.currentTarget.checked) setForceWithLease(false);
          }}
        />
        Force (dangerous)
      </label>
      <label class="check">
        <input type="checkbox" checked={tags()} onChange={(e) => setTags(e.currentTarget.checked)} />
        Include tags
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Cancel
        </button>
        <button class="btn primary" type="submit" disabled={!state.repo}>
          Push
        </button>
      </div>
    </form>
  );
}

function ProfilesForm() {
  const [name, setName] = createSignal("");
  const [userName, setUserName] = createSignal("");
  const [email, setEmail] = createSignal("");
  const [local, setLocal] = createSignal(true);
  return (
    <div>
      <h2>Work profiles</h2>
      <p class="hint">Saved identities you can apply as local or global Git user.name / user.email.</p>
      <ul class="recent">
        <For each={state.profiles}>
          {(profile) => (
            <li>
              <button type="button" onClick={() => void applyProfile(profile.id)}>
                <strong>
                  {profile.name}
                  {state.activeProfileId === profile.id ? " · active" : ""}
                </strong>
                <span>
                  {profile.userName} &lt;{profile.email}&gt; · {profile.local ? "local" : "global"}
                </span>
              </button>
              <button class="mini" type="button" onClick={() => deleteProfile(profile.id)}>
                Delete
              </button>
            </li>
          )}
        </For>
      </ul>
      <label>
        Profile name
        <input value={name()} onInput={(e) => setName(e.currentTarget.value)} placeholder="Work" />
      </label>
      <label>
        user.name
        <input value={userName()} onInput={(e) => setUserName(e.currentTarget.value)} />
      </label>
      <label>
        user.email
        <input value={email()} onInput={(e) => setEmail(e.currentTarget.value)} />
      </label>
      <label class="check">
        <input type="checkbox" checked={local()} onChange={(e) => setLocal(e.currentTarget.checked)} />
        Apply as local repo config
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Close
        </button>
        <button
          class="btn primary"
          type="button"
          disabled={!name().trim() || !userName().trim() || !email().trim()}
          onClick={() => {
            const profile: WorkProfile = {
              id: `${Date.now()}`,
              name: name().trim(),
              userName: userName().trim(),
              email: email().trim(),
              local: local(),
            };
            saveProfile(profile);
            void applyProfile(profile.id);
            setName("");
            setUserName("");
            setEmail("");
          }}
        >
          Save & apply
        </button>
      </div>
    </div>
  );
}

function editorPath(request: { type: string; path?: string }) {
  return request.type === "editor" ? request.path : undefined;
}

function initPath(request: { type: string; path?: string }) {
  return request.type === "init" ? request.path : undefined;
}

function renameBranchName(request: { type: string; name?: string }) {
  return request.type === "renameBranch" ? request.name ?? "" : "";
}

function rebaseOnto(request: { type: string; onto?: string }) {
  return request.type === "rebase" ? request.onto : undefined;
}

function LfsTrackForm() {
  const [pattern, setPattern] = createSignal(state.selectedPath ?? "");
  const [lockable, setLockable] = createSignal(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!state.repo || !pattern().trim()) return;
        setDialog(null);
        void runOp("Tracking LFS pattern", () =>
          rpc("lfsTrack", {
            repo: state.repo,
            pattern: pattern().trim(),
            lockable: lockable(),
          }),
        ).then(() => loadLfs());
      }}
    >
      <h2>Track with Git LFS</h2>
      <p class="hint">Adds a pattern to `.gitattributes`. Use globs like `*.psd` or a relative file path.</p>
      <label>
        Pattern
        <input value={pattern()} onInput={(event) => setPattern(event.currentTarget.value)} placeholder="*.psd" required />
      </label>
      <label class="check">
        <input type="checkbox" checked={lockable()} onChange={(event) => setLockable(event.currentTarget.checked)} />
        Lockable (read-only until locked)
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Cancel
        </button>
        <button class="btn primary" type="submit" disabled={!pattern().trim()}>
          Track
        </button>
      </div>
    </form>
  );
}

function BisectForm() {
  const [bad, setBad] = createSignal(state.selectedCommit ?? state.summary?.head ?? "HEAD");
  const [good, setGood] = createSignal("");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!state.repo || !bad().trim() || !good().trim()) return;
        setDialog(null);
        void runOp("Starting bisect", () =>
          rpc("bisectStart", {
            repo: state.repo,
            bad: bad().trim(),
            good: good().trim(),
          }),
        );
      }}
    >
      <h2>Start bisect</h2>
      <p class="hint">Mark a known-bad commit and a known-good ancestor. Trellis will check out the midpoint for you to test.</p>
      <label>
        Bad (contains the bug)
        <input value={bad()} onInput={(event) => setBad(event.currentTarget.value)} placeholder="HEAD" required />
      </label>
      <label>
        Good (known working)
        <input value={good()} onInput={(event) => setGood(event.currentTarget.value)} placeholder="hash or tag" required />
      </label>
      <div class="modal-actions">
        <button class="btn" type="button" onClick={() => setDialog(null)}>
          Cancel
        </button>
        <button class="btn primary" type="submit" disabled={!bad().trim() || !good().trim()}>
          Start
        </button>
      </div>
    </form>
  );
}

function RebaseForm(props: { onto?: string }) {
  const initial = () => {
    if (!props.onto) return null;
    return state.commits.find((row) => row.hash === props.onto || row.short === props.onto) ?? null;
  };
  const seed = initial();
  const [onto, setOnto] = createSignal(props.onto ?? "");
  const [ontoShort, setOntoShort] = createSignal(seed?.short ?? (props.onto ? props.onto.slice(0, 7) : ""));
  const [ontoSubject, setOntoSubject] = createSignal(seed?.subject ?? "");
  const [filter, setFilter] = createSignal("");
  const [phase, setPhase] = createSignal<"pick" | "plan">(props.onto ? "plan" : "pick");
  const [steps, setSteps] = createSignal<
    Array<{ hash: string; short: string; subject: string; action: string }>
  >([]);
  const [loading, setLoading] = createSignal(false);

  const candidates = createMemo(() => {
    const q = filter().trim().toLowerCase();
    const rows = state.commits;
    const matched = !q
      ? rows
      : rows.filter(
          (row) =>
            row.short.toLowerCase().includes(q) ||
            row.hash.toLowerCase().startsWith(q) ||
            row.subject.toLowerCase().includes(q) ||
            row.author.toLowerCase().includes(q) ||
            row.refs.some((ref) => ref.name.toLowerCase().includes(q)),
        );
    return matched.slice(0, 100);
  });

  async function loadPlan(base: string) {
    if (!state.repo || !base.trim()) return;
    setLoading(true);
    try {
      const rows = await rpc<Array<{ hash: string; short: string; subject: string }>>("rebaseCommits", {
        repo: state.repo,
        rev: base.trim(),
      });
      setSteps(rows.map((row) => ({ ...row, action: "pick" })));
      if (rows.length === 0) toast("Nothing to rebase onto that commit");
    } catch (error) {
      toast(errorText(error), "error");
      setSteps([]);
    } finally {
      setLoading(false);
    }
  }

  function pickBase(hash: string, short: string, subject: string) {
    setOnto(hash);
    setOntoShort(short);
    setOntoSubject(subject);
    setPhase("plan");
    void loadPlan(hash);
  }

  onMount(() => {
    if (onto() && phase() === "plan") void loadPlan(onto());
  });

  function move(index: number, delta: number) {
    const next = steps().slice();
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setSteps(next);
  }

  return (
    <form
      class="rebase-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!state.repo || !onto().trim() || steps().length === 0) return;
        setDialog(null);
        void runOp("Rebasing", () =>
          rpc("rebaseStart", {
            repo: state.repo,
            onto: onto().trim(),
            steps: steps().map((step) => ({
              hash: step.hash,
              action: step.action,
              subject: step.subject,
            })),
          }),
        );
      }}
    >
      <header class="rebase-chrome">
        <div>
          <h2>Interactive rebase</h2>
          <p class="hint">
            {phase() === "pick"
              ? "Choose the base commit. Commits after it will be rewritten onto that base."
              : "Oldest first. Set pick / squash / fixup / drop / edit / reword, reorder, then start."}
          </p>
        </div>
      </header>

      <Show when={phase() === "pick"}>
        <label class="rebase-filter">
          Filter commits
          <input
            value={filter()}
            placeholder="subject, author, hash, or branch"
            autofocus
            onInput={(event) => setFilter(event.currentTarget.value)}
          />
        </label>
        <ul class="rebase-picker" role="listbox" aria-label="Base commit">
          <For each={candidates()} fallback={<li class="hint">No commits match.</li>}>
            {(row) => (
              <li>
                <button
                  type="button"
                  role="option"
                  classList={{ selected: row.hash === onto() }}
                  onClick={() => pickBase(row.hash, row.short, row.subject)}
                >
                  <span class="mono">{row.short}</span>
                  <span class="rebase-subject" title={row.subject}>
                    {row.subject}
                  </span>
                  <span class="rebase-meta">
                    {row.author}
                    <Show when={row.refs.length > 0}> · {row.refs.map((ref) => ref.name).join(", ")}</Show>
                  </span>
                </button>
              </li>
            )}
          </For>
        </ul>
        <p class="hint quiet">Showing loaded history ({candidates().length} of {state.commits.length}). Select a row — no typing required.</p>
        <div class="modal-actions">
          <button class="btn" type="button" onClick={() => setDialog(null)}>
            Cancel
          </button>
        </div>
      </Show>

      <Show when={phase() === "plan"}>
        <div class="rebase-base">
          <div>
            <span class="quiet">Onto</span>
            <strong class="mono"> {ontoShort() || onto().slice(0, 7)}</strong>
            <Show when={ontoSubject()}>
              <span class="rebase-subject"> — {ontoSubject()}</span>
            </Show>
          </div>
          <button
            class="mini"
            type="button"
            onClick={() => {
              setPhase("pick");
              setSteps([]);
            }}
          >
            Change base
          </button>
        </div>
        <ul class="rebase-list">
          <For each={steps()} fallback={<li class="hint">{loading() ? "Loading plan…" : "No commits in this plan."}</li>}>
            {(step, index) => (
              <li>
                <select
                  value={step.action}
                  onChange={(event) => {
                    const next = steps().slice();
                    next[index()] = { ...step, action: event.currentTarget.value };
                    setSteps(next);
                  }}
                >
                  <option value="pick">pick</option>
                  <option value="reword">reword</option>
                  <option value="edit">edit</option>
                  <option value="squash">squash</option>
                  <option value="fixup">fixup</option>
                  <option value="drop">drop</option>
                </select>
                <span class="mono" title={step.hash}>
                  {step.short}
                </span>
                <span class="rebase-subject" title={step.subject}>
                  {step.subject}
                </span>
                <button class="mini" type="button" onClick={() => move(index(), -1)} aria-label="Move up">
                  ↑
                </button>
                <button class="mini" type="button" onClick={() => move(index(), 1)} aria-label="Move down">
                  ↓
                </button>
              </li>
            )}
          </For>
        </ul>
        <div class="modal-actions">
          <button class="btn" type="button" onClick={() => setDialog(null)}>
            Cancel
          </button>
          <button class="btn primary" type="submit" disabled={steps().length === 0 || loading()}>
            Start rebase
          </button>
        </div>
      </Show>
    </form>
  );
}

async function start(label: string, action: () => Promise<string>) {
  setState("busy", label);
  try {
    const path = await action();
    await openRepo(path);
  } catch (error) {
    toast(errorText(error), "error");
    setState("busy", null);
  }
}
