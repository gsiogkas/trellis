import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { rpc } from "../api";
import { relativeTime } from "../format";
import {
  ask,
  autoDraftMessage,
  clearChangePicks,
  commitNow,
  discardPaths,
  draftMessage,
  openEditor,
  runOp,
  selectPath,
  selectWorkingCopy,
  setChangePicks,
  setCommitBody,
  setCommitSubject,
  setDialog,
  setState,
  stageAllChanges,
  stagePaths,
  state,
  toast,
  toggleChangePick,
  unstageAllChanges,
  unstagePaths,
  showFileHistory,
} from "../store";
import type { CommitFile, FileChange } from "../types";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import { Tip } from "./Tip";

export function Changes() {
  const [menu, setMenu] = createSignal<
    | { kind: "change"; x: number; y: number; file: FileChange }
    | { kind: "commit"; x: number; y: number; file: CommitFile }
    | null
  >(null);
  const viewingCommit = () => state.selectedCommit !== null;
  const commit = () => state.commits.find((item) => item.hash === state.selectedCommit);
  const work = () => state.status?.files ?? [];
  const conflicts = createMemo(() => work().filter((file) => file.conflicted));
  const staged = createMemo(() => work().filter((file) => file.staged && !file.conflicted));
  const unstaged = createMemo(() =>
    work().filter((file) => file.unstaged && !file.untracked && !file.conflicted),
  );
  const untracked = createMemo(() => work().filter((file) => file.untracked && !file.conflicted));
  const subject = () => state.commitSubject || state.commitMessage.split("\n")[0] || "";
  const modelReady = () => state.providers.some((provider) => provider.id === "openai" && provider.available);
  const picks = () => state.changePicks;
  const pickedList = () => Object.keys(picks()).filter((path) => picks()[path]);
  const allWorkPaths = () => work().map((file) => file.path);
  const allPicked = () => {
    const paths = allWorkPaths();
    return paths.length > 0 && paths.every((path) => !!picks()[path]);
  };

  function changeMenuItems(file: FileChange): ContextMenuItem[] {
    const items: ContextMenuItem[] = [
      {
        id: "diff",
        label: "View diff",
        run: () => selectPath(file.path, file.staged && !file.unstaged),
      },
      {
        id: "edit",
        label: "Edit",
        run: () => openEditor(file.path),
      },
      {
        id: "history",
        label: "File history",
        run: () => void showFileHistory(file.path),
      },
      {
        id: "copy",
        label: "Copy path",
        run: () => {
          void navigator.clipboard.writeText(file.path).then(
            () => toast("Path copied"),
            () => toast("Could not copy path", "error"),
          );
        },
      },
    ];
    if (file.conflicted) {
      items.push({ id: "sep", label: "", separator: true });
      items.push({
        id: "ours",
        label: "Keep current",
        run: () =>
          void runOp("Keeping current", () =>
            rpc("conflictTake", { repo: state.repo, path: file.path, side: "ours" }),
          ),
      });
      items.push({
        id: "theirs",
        label: "Take incoming",
        run: () =>
          void runOp("Taking incoming", () =>
            rpc("conflictTake", { repo: state.repo, path: file.path, side: "theirs" }),
          ),
      });
    } else {
      items.push({ id: "sep", label: "", separator: true });
      if (file.unstaged || file.untracked) {
        items.push({
          id: "stage",
          label: "Stage",
          run: () => void stagePaths([file.path]).then(() => autoDraftMessage()),
        });
      }
      if (file.staged) {
        items.push({
          id: "unstage",
          label: "Unstage",
          run: () => void unstagePaths([file.path]),
        });
      }
      items.push({
        id: "discard",
        label: "Discard…",
        danger: true,
        run: () =>
          ask({
            title: `Discard changes to ${file.path}?`,
            body: "Uncommitted work in this path is parked so Undo can restore it.",
            label: "Discard",
            danger: true,
            run: () => discardPaths([file.path]),
          }),
      });
    }
    return items;
  }

  function commitFileMenuItems(file: CommitFile): ContextMenuItem[] {
    const items: ContextMenuItem[] = [
      {
        id: "diff",
        label: "View diff",
        run: () => selectPath(file.path, false),
      },
      {
        id: "edit",
        label: "Edit",
        run: () => openEditor(file.path),
      },
      {
        id: "history",
        label: "File history",
        run: () => void showFileHistory(file.path),
      },
      {
        id: "copy",
        label: "Copy path",
        run: () => {
          void navigator.clipboard.writeText(file.path).then(
            () => toast("Path copied"),
            () => toast("Could not copy path", "error"),
          );
        },
      },
    ];
    const rev = state.selectedCommit;
    if (rev && !state.compareBase) {
      items.push({ id: "sep-restore", label: "", separator: true });
      items.push({
        id: "restore",
        label: "Restore this version…",
        run: () =>
          ask({
            title: `Restore ${file.path} from ${rev.slice(0, 7)}?`,
            body: "Replaces the worktree and index for this path with the selected revision.",
            label: "Restore",
            danger: true,
            run: () =>
              runOp("Restoring path", () =>
                rpc("restoreFromRev", { repo: state.repo, rev, paths: [file.path] }),
              ),
          }),
      });
    }
    return items;
  }

  return (
    <aside class="changes">
      <header>
        <h2>
          {viewingCommit() ? "Commit" : "Stage & commit"}
          <Tip
            title="Stage & commit"
            body="Stage selects what goes into the next commit. Discard deletes unstaged edits (use Snapshot/Stash first if unsure). Keep the subject short; details go in the body. Prefer Commit over Amend/force options until you know the branch is private."
          />
        </h2>
        <Show when={!viewingCommit()}>
          <div class="row-actions">
            <button
              class="mini"
              classList={{ ready: unstaged().length + untracked().length > 0 }}
              type="button"
              disabled={unstaged().length + untracked().length === 0}
              title="Stage all changes"
              onClick={() => void stageAllChanges().then(() => autoDraftMessage())}
            >
              Stage all
            </button>
            <button
              class="mini"
              classList={{ ready: staged().length > 0 }}
              type="button"
              disabled={staged().length === 0}
              title="Unstage all"
              onClick={() => void unstageAllChanges()}
            >
              Unstage all
            </button>
          </div>
        </Show>
      </header>

      <Show when={state.summary?.rebaseInProgress}>
        <div class="banner rebase-banner">
          <strong>Rebase in progress</strong>
          <div class="row-actions">
            <button class="mini" type="button" onClick={() => void runOp("Continuing rebase", () => rpc("rebaseContinue", { repo: state.repo }))}>
              Continue
            </button>
            <button class="mini" type="button" onClick={() => void runOp("Skipping rebase step", () => rpc("rebaseSkip", { repo: state.repo }))}>
              Skip
            </button>
            <button
              class="mini"
              type="button"
              onClick={() =>
                ask({
                  title: "Abort rebase?",
                  body: "Returns the branch to the state before the rebase started.",
                  label: "Abort",
                  danger: true,
                  run: () => runOp("Aborting rebase", () => rpc("rebaseAbort", { repo: state.repo })),
                })
              }
            >
              Abort
            </button>
          </div>
        </div>
      </Show>

      <Show when={state.summary?.mergeInProgress && !state.summary?.rebaseInProgress}>
        <div class="banner rebase-banner">
          <strong>Merge in progress</strong>
          <div class="row-actions">
            <button class="mini" type="button" onClick={() => void runOp("Continuing merge", () => rpc("mergeContinue", { repo: state.repo }))}>
              Continue
            </button>
            <button
              class="mini"
              type="button"
              onClick={() =>
                ask({
                  title: "Abort merge?",
                  body: "Returns the branch to the state before the merge started.",
                  label: "Abort",
                  danger: true,
                  run: () => runOp("Aborting merge", () => rpc("mergeAbort", { repo: state.repo })),
                })
              }
            >
              Abort
            </button>
          </div>
        </div>
      </Show>

      <Show when={state.summary?.cherryPickInProgress && !state.summary?.rebaseInProgress}>
        <div class="banner rebase-banner">
          <strong>Cherry-pick in progress</strong>
          <div class="row-actions">
            <button
              class="mini"
              type="button"
              onClick={() => void runOp("Continuing cherry-pick", () => rpc("cherryPickContinue", { repo: state.repo }))}
            >
              Continue
            </button>
            <button
              class="mini"
              type="button"
              onClick={() =>
                ask({
                  title: "Abort cherry-pick?",
                  body: "Returns the branch to the state before the cherry-pick started.",
                  label: "Abort",
                  danger: true,
                  run: () => runOp("Aborting cherry-pick", () => rpc("cherryPickAbort", { repo: state.repo })),
                })
              }
            >
              Abort
            </button>
          </div>
        </div>
      </Show>

      <Show when={state.compareBase && state.compareTip}>
        <div class="banner rebase-banner">
          <strong>
            Comparing {state.compareBase}…{state.compareTip}
          </strong>
          <div class="row-actions">
            <button class="mini" type="button" onClick={() => selectWorkingCopy()}>
              Clear
            </button>
          </div>
        </div>
      </Show>

      <Show when={state.summary?.bisectInProgress}>
        <div class="banner rebase-banner">
          <strong>Bisect in progress</strong>
          <Show when={state.bisect?.firstBad}>
            <p class="hint">
              First bad: <span class="mono">{state.bisect?.firstBad?.slice(0, 7)}</span>
            </p>
          </Show>
          <Show when={!state.bisect?.firstBad && state.bisect?.currentShort}>
            <p class="hint">
              Testing <span class="mono">{state.bisect?.currentShort}</span>
              <Show when={state.bisect?.subject}> — {state.bisect?.subject}</Show>
              <Show when={state.bisect?.stepsLeft != null}> · ~{state.bisect?.stepsLeft} left</Show>
            </p>
          </Show>
          <div class="row-actions">
            <button
              class="mini"
              type="button"
              disabled={!!state.bisect?.firstBad}
              onClick={() => void runOp("Marking good", () => rpc("bisectGood", { repo: state.repo }))}
            >
              Good
            </button>
            <button
              class="mini"
              type="button"
              disabled={!!state.bisect?.firstBad}
              onClick={() => void runOp("Marking bad", () => rpc("bisectBad", { repo: state.repo }))}
            >
              Bad
            </button>
            <button
              class="mini"
              type="button"
              disabled={!!state.bisect?.firstBad}
              onClick={() => void runOp("Skipping bisect", () => rpc("bisectSkip", { repo: state.repo }))}
            >
              Skip
            </button>
            <button
              class="mini"
              type="button"
              onClick={() =>
                ask({
                  title: "Reset bisect?",
                  body: "Ends the bisect and returns HEAD to the starting point.",
                  label: "Reset",
                  danger: true,
                  run: () => runOp("Resetting bisect", () => rpc("bisectReset", { repo: state.repo })),
                })
              }
            >
              Reset
            </button>
          </div>
        </div>
      </Show>

      <Show when={viewingCommit() && commit()}>
        <div class="commit-detail">
          <strong>{commit()?.subject}</strong>
          <p>
            {commit()?.author} · {commit() ? relativeTime(commit()!.at) : ""} · {commit()?.short}
          </p>
          <div class="row-actions">
            <button class="mini" type="button" onClick={() => void copyHash(commit()?.hash ?? "")}>
              Copy hash
            </button>
            <button class="mini" type="button" onClick={() => setDialog({ type: "rebase", onto: state.selectedCommit ?? undefined })}>
              Rebase onto…
            </button>
            <Show when={state.summary?.bisectInProgress && !state.bisect?.firstBad}>
              <button
                class="mini"
                type="button"
                onClick={() =>
                  void runOp("Marking good", () =>
                    rpc("bisectGood", { repo: state.repo, rev: state.selectedCommit }),
                  )
                }
              >
                Mark good
              </button>
              <button
                class="mini"
                type="button"
                onClick={() =>
                  void runOp("Marking bad", () =>
                    rpc("bisectBad", { repo: state.repo, rev: state.selectedCommit }),
                  )
                }
              >
                Mark bad
              </button>
            </Show>
            <button
              class="mini"
              type="button"
              onClick={() =>
                ask({
                  title: "Cherry-pick this commit?",
                  body: "The commit is applied onto the current branch.",
                  label: "Cherry-pick",
                  run: () => runOp("Cherry-picking", () => rpc("cherryPick", { repo: state.repo, rev: state.selectedCommit })),
                })
              }
            >
              Cherry-pick
            </button>
            <button
              class="mini"
              type="button"
              onClick={() =>
                ask({
                  title: "Revert this commit?",
                  body: "A new commit is created that undoes these changes.",
                  label: "Revert",
                  run: () => runOp("Reverting", () => rpc("revert", { repo: state.repo, rev: state.selectedCommit })),
                })
              }
            >
              Revert
            </button>
            <button
              class="mini"
              type="button"
              onClick={() =>
                ask({
                  title: "Check out this commit?",
                  body: "HEAD becomes detached at this commit. Branches are not moved.",
                  label: "Check out",
                  run: () => runOp("Checking out", () => rpc("detach", { repo: state.repo, rev: state.selectedCommit })),
                })
              }
            >
              Check out
            </button>
          </div>
        </div>
        <ul class="file-list">
          <For each={state.commitFiles}>
            {(file) => (
              <li classList={{ selected: state.selectedPath === file.path }}>
                <button
                  type="button"
                  class="file-main"
                  onClick={() => selectPath(file.path, false)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setMenu({ kind: "commit", x: event.clientX, y: event.clientY, file });
                  }}
                >
                  <em data-status={file.status}>{file.status}</em>
                  <span title={file.path}>{file.path}</span>
                </button>
              </li>
            )}
          </For>
        </ul>
        <Show when={state.commitFiles.length === 0}>
          <p class="hint">{state.filesLoading ? "Loading files…" : "This commit does not change any files."}</p>
        </Show>
      </Show>

      <Show when={!viewingCommit()}>
        <Show when={work().length > 0}>
          <div class="pick-bar" classList={{ active: pickedList().length > 0 }}>
            <PickMaster
              paths={allWorkPaths()}
              title={allPicked() ? "Deselect all changed files" : "Select all changed files"}
            />
            <span>
              {pickedList().length > 0
                ? `${pickedList().length} selected`
                : "Select files"}
            </span>
            <Show when={pickedList().length > 0}>
              <button
                class="mini"
                type="button"
                onClick={() =>
                  void stagePaths(pickedList()).then(() => {
                    clearChangePicks();
                    return autoDraftMessage();
                  })
                }
              >
                Stage
              </button>
              <button
                class="mini"
                type="button"
                onClick={() =>
                  void unstagePaths(pickedList()).then(() => clearChangePicks())
                }
              >
                Unstage
              </button>
              <Show when={!allPicked()}>
                <button
                  class="mini"
                  type="button"
                  onClick={() => setChangePicks(allWorkPaths(), true)}
                >
                  Select all
                </button>
              </Show>
              <button class="mini" type="button" onClick={() => clearChangePicks()}>
                Deselect
              </button>
            </Show>
          </div>
        </Show>

        <div class="change-scroll">
          <ChangeSection
            title="Conflicts"
            files={conflicts()}
            empty=""
            actionLabel=""
            onMenu={(event, file) => setMenu({ kind: "change", x: event.clientX, y: event.clientY, file })}
          />
          <ChangeSection
            title="Staged"
            files={staged()}
            empty="Nothing staged yet."
            actionLabel="Unstage"
            onAction={(paths) => void unstagePaths(paths)}
            onMenu={(event, file) => setMenu({ kind: "change", x: event.clientX, y: event.clientY, file })}
          />
          <ChangeSection
            title="Unstaged"
            files={unstaged()}
            empty="No unstaged edits."
            actionLabel="Stage"
            onAction={(paths) => void stagePaths(paths).then(() => autoDraftMessage())}
            onMenu={(event, file) => setMenu({ kind: "change", x: event.clientX, y: event.clientY, file })}
          />
          <ChangeSection
            title="Untracked"
            files={untracked()}
            empty="No untracked files."
            actionLabel="Stage"
            onAction={(paths) => void stagePaths(paths).then(() => autoDraftMessage())}
            onMenu={(event, file) => setMenu({ kind: "change", x: event.clientX, y: event.clientY, file })}
          />
          <Show when={work().length === 0}>
            <p class="hint">Working tree is clean.</p>
          </Show>
        </div>

        <form
          class="commit-box"
          onSubmit={(event) => {
            event.preventDefault();
            void commitNow();
          }}
        >
          <div class="commit-label">
            <span>Summary</span>
            <Show when={state.messageSuggested && !state.messageEdited}>
              <em class="suggested">Suggested — edit anytime</em>
            </Show>
          </div>
          <input
            class="commit-subject"
            placeholder="Short summary (50–72 chars ideal)"
            value={state.commitSubject}
            onInput={(event) => setCommitSubject(event.currentTarget.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                void commitNow();
              }
            }}
          />
          <label class="commit-label" for="commit-body">
            <span>Description</span>
          </label>
          <textarea
            id="commit-body"
            rows="4"
            placeholder="Optional longer description"
            value={state.commitBody}
            onInput={(event) => setCommitBody(event.currentTarget.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                void commitNow();
              }
            }}
          />
          <div class="commit-meta">
            <span classList={{ warn: subject().length > 72 }}>{subject().length}/72</span>
            <label class="check">
              <input type="checkbox" checked={state.amend} onChange={(event) => setState("amend", event.currentTarget.checked)} />
              Amend
            </label>
          </div>
          <div class="row-actions">
            <button
              class="mini"
              type="button"
              title="Regenerate a local suggestion"
              onClick={() => void autoDraftMessage(true)}
            >
              Suggest
            </button>
            <button class="mini" type="button" onClick={() => void draftMessage("heuristic", "explain")}>
              Explain
            </button>
            <button
              class="mini"
              type="button"
              disabled={!modelReady()}
              title={modelReady() ? "Send a truncated diff to the configured model" : "Set TRELLIS_AI_KEY first"}
              onClick={() => void draftMessage("openai", "commit")}
            >
              Ask model
            </button>
            <button class="mini" type="button" onClick={() => setDialog({ type: "settings" })}>
              AI setup
            </button>
          </div>
          <button
            class="btn primary"
            classList={{ ready: staged().length > 0 && !!subject().trim() }}
            type="submit"
            disabled={!subject().trim() || !!state.busy || staged().length === 0}
            title={
              staged().length === 0
                ? "Stage changes before committing"
                : !subject().trim()
                  ? "Enter a commit summary"
                  : "Create a commit"
            }
          >
            Commit {staged().length ? `${staged().length}` : ""}
          </button>
        </form>
      </Show>
      <Show when={menu()}>
        {(item) => (
          <ContextMenu
            x={item().x}
            y={item().y}
            items={
              item().kind === "change"
                ? changeMenuItems(item().file as FileChange)
                : commitFileMenuItems(item().file as CommitFile)
            }
            onClose={() => setMenu(null)}
          />
        )}
      </Show>
    </aside>
  );
}

function PickMaster(props: { paths: string[]; title?: string }) {
  let input: HTMLInputElement | undefined;
  const selectedCount = () => props.paths.filter((path) => !!state.changePicks[path]).length;
  const allOn = () => props.paths.length > 0 && selectedCount() === props.paths.length;
  createEffect(() => {
    if (!input) return;
    const n = selectedCount();
    input.indeterminate = n > 0 && n < props.paths.length;
  });
  return (
    <label class="pick master" title={props.title ?? (allOn() ? "Deselect all" : "Select all")}>
      <input
        ref={(el) => {
          input = el;
        }}
        type="checkbox"
        checked={allOn()}
        disabled={props.paths.length === 0}
        onChange={() => setChangePicks(props.paths, !allOn())}
      />
    </label>
  );
}

function ChangeSection(props: {
  title: string;
  files: FileChange[];
  empty: string;
  actionLabel: string;
  onAction?: (paths: string[]) => void;
  onMenu?: (event: MouseEvent, file: FileChange) => void;
}) {
  if (props.files.length === 0 && !props.empty) return null;
  const paths = () => props.files.map((file) => file.path);
  return (
    <section class="change-section">
      <header>
        <div class="section-heading">
          <Show when={props.files.length > 0}>
            <PickMaster
              paths={paths()}
              title={`Select or deselect all in ${props.title}`}
            />
          </Show>
          <h3>
            {props.title}
            <span class="count">{props.files.length}</span>
          </h3>
        </div>
        <Show when={props.files.length > 0 && props.onAction && props.actionLabel}>
          <button class="mini" type="button" onClick={() => props.onAction?.(props.files.map((file) => file.path))}>
            {props.actionLabel} all
          </button>
        </Show>
      </header>
      <Show when={props.files.length === 0}>
        <p class="hint quiet">{props.empty}</p>
      </Show>
      <ul class="file-list">
        <For each={props.files}>
          {(file) => (
            <li classList={{ selected: state.selectedPath === file.path }}>
              <label class="pick">
                <input
                  type="checkbox"
                  checked={!!state.changePicks[file.path]}
                  onChange={() => toggleChangePick(file.path)}
                />
              </label>
              <button
                type="button"
                class="file-main"
                onClick={() => selectPath(file.path, file.staged && !file.unstaged)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  props.onMenu?.(event, file);
                }}
              >
                <em data-status={file.status}>{file.status}</em>
                <span title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}>{file.path}</span>
              </button>
              <div class="row-actions">
                <Show when={file.conflicted}>
                  <button class="mini ready" type="button" onClick={() => setDialog({ type: "conflict", path: file.path })}>
                    Merge…
                  </button>
                  <button class="mini" type="button" onClick={() => void runOp("Keeping current", () => rpc("conflictTake", { repo: state.repo, path: file.path, side: "ours" }))}>
                    Current
                  </button>
                  <button class="mini" type="button" onClick={() => void runOp("Taking incoming", () => rpc("conflictTake", { repo: state.repo, path: file.path, side: "theirs" }))}>
                    Incoming
                  </button>
                </Show>
                <Show when={file.unstaged && !file.conflicted}>
                  <button
                    class="mini"
                    type="button"
                    onClick={() => void stagePaths([file.path]).then(() => autoDraftMessage())}
                  >
                    Stage
                  </button>
                </Show>
                <Show when={file.staged && !file.conflicted}>
                  <button class="mini" type="button" onClick={() => void unstagePaths([file.path])}>
                    Unstage
                  </button>
                </Show>
                <button class="mini" type="button" title="Edit" onClick={() => openEditor(file.path)}>
                  Edit
                </button>
                <button
                  class="mini"
                  type="button"
                  title="Discard"
                  onClick={() =>
                    ask({
                      title: `Discard changes to ${file.path}?`,
                      body: "Uncommitted work in this path is parked so Undo can restore it.",
                      label: "Discard",
                      danger: true,
                      run: () => discardPaths([file.path]),
                    })
                  }
                >
                  Discard
                </button>
              </div>
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}

async function copyHash(hash: string) {
  try {
    await navigator.clipboard.writeText(hash);
    toast("Hash copied");
  } catch {
    toast("Could not copy the hash", "error");
  }
}
