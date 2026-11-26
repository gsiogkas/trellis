import { For, Show } from "solid-js";
import { rpc } from "../api";
import { relativeTime } from "../format";
import { ask, commitNow, draftMessage, runOp, selectPath, setDialog, setState, state, toast } from "../store";
import type { FileChange } from "../types";

export function Changes() {
  const viewingCommit = () => state.selectedCommit !== null;
  const commit = () => state.commits.find((item) => item.hash === state.selectedCommit);
  const files = () => (viewingCommit() ? state.commitFiles : (state.status?.files ?? []));
  const subject = () => state.commitMessage.split("\n")[0] ?? "";
  const modelReady = () => state.providers.some((provider) => provider.id === "openai" && provider.available);
  return (
    <aside class="changes">
      <header>
        <h2>{viewingCommit() ? "Commit" : "Changes"}</h2>
        <Show when={!viewingCommit()}>
          <div class="row-actions">
            <button class="mini" type="button" onClick={() => void runOp("Staging", () => rpc("stageAll", { repo: state.repo }))}>
              Stage all
            </button>
            <button class="mini" type="button" onClick={() => void runOp("Unstaging", () => rpc("unstageAll", { repo: state.repo }))}>
              Unstage all
            </button>
          </div>
        </Show>
      </header>
      <Show when={state.summary?.conflicted && !viewingCommit()}>
        <div class="conflict">
          <p>Some files are conflicted. Choose a side, then commit. During a rebase, Git swaps the meaning of ours and theirs.</p>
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
      </Show>
      <ul class="file-list">
        <For each={files()}>
          {(file) => (
            <li classList={{ selected: state.selectedPath === file.path }}>
              <button type="button" onClick={() => selectPath(file.path, isWork(file) && file.staged && !file.unstaged)}>
                <em data-status={file.status}>{file.status}</em>
                <span title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}>
                  {file.path}
                  <Show when={"untracked" in file && (file as FileChange).conflicted}>
                    <small> conflict</small>
                  </Show>
                </span>
              </button>
              <Show when={!viewingCommit() && "staged" in file}>
                <div class="row-actions">
                  <Show when={(file as FileChange).conflicted}>
                    <button class="mini" type="button" onClick={() => void runOp("Keeping current", () => rpc("conflictTake", { repo: state.repo, path: file.path, side: "ours" }))}>
                      Current
                    </button>
                    <button class="mini" type="button" onClick={() => void runOp("Taking incoming", () => rpc("conflictTake", { repo: state.repo, path: file.path, side: "theirs" }))}>
                      Incoming
                    </button>
                  </Show>
                  <Show when={(file as FileChange).unstaged && !(file as FileChange).conflicted}>
                    <button class="mini" type="button" onClick={() => void runOp("Staging", () => rpc("stage", { repo: state.repo, paths: [file.path] }))}>
                      Stage
                    </button>
                  </Show>
                  <Show when={(file as FileChange).staged && !(file as FileChange).conflicted}>
                    <button class="mini" type="button" onClick={() => void runOp("Unstaging", () => rpc("unstage", { repo: state.repo, paths: [file.path] }))}>
                      Unstage
                    </button>
                  </Show>
                  <button
                    class="mini"
                    type="button"
                    onClick={() =>
                      ask({
                        title: `Discard changes to ${file.path}?`,
                        body: "Uncommitted work in this path is thrown away. This cannot be undone.",
                        label: "Discard",
                        danger: true,
                        run: () => runOp("Discarding", () => rpc("discard", { repo: state.repo, paths: [file.path] })),
                      })
                    }
                  >
                    Discard
                  </button>
                </div>
              </Show>
            </li>
          )}
        </For>
      </ul>
      <Show when={files().length === 0}>
        <p class="hint">
          {state.filesLoading
            ? "Loading files…"
            : viewingCommit()
              ? "This commit does not change any files."
              : "Working tree is clean."}
        </p>
      </Show>
      <Show when={!viewingCommit()}>
        <form
          class="commit-box"
          onSubmit={(event) => {
            event.preventDefault();
            const area = event.currentTarget.querySelector("textarea");
            if (area) setState("commitMessage", area.value);
            void commitNow();
          }}
        >
          <label>
            Message
            <textarea
              rows="5"
              placeholder="What changed, and why"
              value={state.commitMessage}
              onInput={(event) => setState("commitMessage", event.currentTarget.value)}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                  event.preventDefault();
                  void commitNow();
                }
              }}
            />
          </label>
          <div class="commit-meta">
            <span classList={{ warn: subject().length > 72 }}>{subject().length}/72</span>
            <label class="check">
              <input type="checkbox" checked={state.amend} onChange={(event) => setState("amend", event.currentTarget.checked)} />
              Amend
            </label>
          </div>
          <div class="row-actions">
            <button class="mini" type="button" onClick={() => void draftMessage("heuristic", "commit")}>
              Draft message
            </button>
            <button class="mini" type="button" onClick={() => void draftMessage("heuristic", "explain")}>
              Explain
            </button>
            <button
              class="mini"
              type="button"
              disabled={!modelReady()}
              title={modelReady() ? "Send a truncated diff to the configured model" : "Set TRELLIS_AI_KEY and choose the OpenAI-compatible provider"}
              onClick={() => void draftMessage("openai", "commit")}
            >
              Ask model
            </button>
            <button class="mini" type="button" onClick={() => setDialog({ type: "settings" })}>
              AI setup
            </button>
          </div>
          <button class="btn primary" type="submit" disabled={!state.commitMessage.trim() || !!state.busy}>
            Commit
          </button>
        </form>
      </Show>
    </aside>
  );
}

function isWork(file: FileChange | { path: string }): file is FileChange {
  return "staged" in file;
}

async function copyHash(hash: string) {
  try {
    await navigator.clipboard.writeText(hash);
    toast("Hash copied");
  } catch {
    toast("Could not copy the hash", "error");
  }
}
