import { For, onMount, Show } from "solid-js";
import { rpc } from "../api";
import { relativeTime } from "../format";
import { Icon, type IconName } from "../icons";
import {
  ask,
  loadLfs,
  loadReflog,
  loadSubmodules,
  loadWorktrees,
  openRepo,
  runOp,
  selectCommit,
  selectPath,
  setDialog,
  setState,
  state,
} from "../store";
import type { SidebarTab } from "../types";
import { FileExplorer } from "./FileExplorer";

const TABS: { id: SidebarTab; label: string; icon: IconName }[] = [
  { id: "files", label: "Files", icon: "folder" },
  { id: "branches", label: "Branches", icon: "branch" },
  { id: "tags", label: "Tags", icon: "tag" },
  { id: "stashes", label: "Stashes", icon: "stash" },
  { id: "remotes", label: "Remotes", icon: "remote" },
  { id: "lfs", label: "LFS", icon: "image" },
  { id: "submodules", label: "Submodules", icon: "modules" },
  { id: "worktrees", label: "Worktrees", icon: "worktree" },
  { id: "reflog", label: "Reflog", icon: "history" },
];

export function Sidebar() {
  onMount(() => {
    if (state.sidebar === "reflog") void loadReflog();
    if (state.sidebar === "worktrees") void loadWorktrees();
    if (state.sidebar === "lfs") void loadLfs();
    if (state.sidebar === "submodules") void loadSubmodules();
  });

  const count = (id: SidebarTab) => {
    if (id === "branches") return state.branches.length || undefined;
    if (id === "tags") return state.tags.length || undefined;
    if (id === "stashes") return state.stashes.length || undefined;
    if (id === "remotes") return state.remotes.length || undefined;
    if (id === "worktrees") return state.worktrees.length || undefined;
    if (id === "files") return state.status?.files.length || undefined;
    if (id === "lfs") return state.lfs?.files.length || undefined;
    if (id === "submodules") return state.submodules?.modules.length || undefined;
    return undefined;
  };

  function formatSize(size: number | null) {
    if (size == null) return "";
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  return (
    <aside class="sidebar">
      <nav class="side-nav" role="tablist" aria-label="Repository views">
        <For each={TABS}>
          {(tab) => (
            <button
              type="button"
              role="tab"
              aria-selected={state.sidebar === tab.id}
              title={tab.label}
              onClick={() => {
                setState("sidebar", tab.id);
                if (tab.id === "reflog") void loadReflog();
                if (tab.id === "worktrees") void loadWorktrees();
                if (tab.id === "lfs") void loadLfs();
                if (tab.id === "submodules") void loadSubmodules();
              }}
            >
              <Icon name={tab.icon} size={14} />
              <span>{tab.label}</span>
              <Show when={count(tab.id)}>
                {(value) => <em>{value()}</em>}
              </Show>
            </button>
          )}
        </For>
      </nav>
      <div class="side-body">
        <Show when={state.sidebar === "branches"}>
          <div class="side-tools">
            <button class="btn" type="button" onClick={() => setDialog({ type: "branch" })}>
              New branch
            </button>
          </div>
          <ul class="side-list">
            <For each={state.branches}>
              {(branch) => (
                <li classList={{ current: branch.current }}>
                  <button
                    type="button"
                    disabled={branch.current}
                    onClick={() => void runOp("Switching", () => rpc("switchBranch", { repo: state.repo, name: branch.name }))}
                  >
                    <strong>{branch.name}</strong>
                    <span>{branch.upstream ?? branch.short}</span>
                  </button>
                  <Show when={!branch.current}>
                    <button
                      class="mini"
                      type="button"
                      onClick={() =>
                        ask({
                          title: `Delete ${branch.name}?`,
                          body: "The branch pointer is removed. Commits stay reachable from the reflog until Git prunes them.",
                          label: "Delete branch",
                          danger: true,
                          run: () => runOp("Deleting branch", () => rpc("deleteBranch", { repo: state.repo, name: branch.name, force: false })),
                        })
                      }
                    >
                      Delete
                    </button>
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <Show when={state.sidebar === "tags"}>
          <div class="side-tools">
            <button class="btn" type="button" onClick={() => setDialog({ type: "tag" })}>
              New tag
            </button>
          </div>
          <ul class="side-list">
            <For each={state.tags}>
              {(tag) => (
                <li>
                  <button type="button" onClick={() => void selectCommit(tag.hash)}>
                    <strong>{tag.name}</strong>
                    <span>{tag.short}</span>
                  </button>
                  <button
                    class="mini"
                    type="button"
                    onClick={() =>
                      ask({
                        title: `Delete tag ${tag.name}?`,
                        body: "This removes the local tag only.",
                        label: "Delete tag",
                        danger: true,
                        run: () => runOp("Deleting tag", () => rpc("deleteTag", { repo: state.repo, name: tag.name })),
                      })
                    }
                  >
                    Delete
                  </button>
                </li>
              )}
            </For>
          </ul>
          <Show when={state.tags.length === 0}>
            <p class="hint">No tags yet.</p>
          </Show>
        </Show>
        <Show when={state.sidebar === "stashes"}>
          <div class="side-tools">
            <button
              class="btn"
              classList={{ ready: !!(state.summary?.dirty || (state.status?.files.length ?? 0) > 0) }}
              type="button"
              disabled={!(state.summary?.dirty || (state.status?.files.length ?? 0) > 0)}
              title="Stash tracked changes"
              onClick={() => void runOp("Stashing", () => rpc("stashPush", { repo: state.repo, includeUntracked: false }))}
            >
              Stash
            </button>
            <button
              class="btn"
              classList={{ ready: !!(state.summary?.dirty || (state.status?.files.length ?? 0) > 0) }}
              type="button"
              disabled={!(state.summary?.dirty || (state.status?.files.length ?? 0) > 0)}
              title="Stash including untracked files"
              onClick={() =>
                void runOp("Stashing", () => rpc("stashPush", { repo: state.repo, includeUntracked: true }))
              }
            >
              Stash +untracked
            </button>
            <button
              class="btn"
              classList={{ ready: state.stashes.length > 0 }}
              type="button"
              disabled={state.stashes.length === 0}
              title="Pop the latest stash"
              onClick={() =>
                ask({
                  title: "Pop the latest stash?",
                  body: "Applies stash@{0} and removes it.",
                  label: "Pop stash",
                  run: () => runOp("Popping stash", () => rpc("stashPop", { repo: state.repo, index: 0 })),
                })
              }
            >
              Pop latest
            </button>
          </div>
          <ul class="side-list">
            <For each={state.stashes}>
              {(stash) => (
                <li>
                  <div class="stack">
                    <strong>{stash.message}</strong>
                    <span>
                      {stash.name}
                      {stash.index === 0 ? " · latest" : ""}
                    </span>
                  </div>
                  <div class="row-actions">
                    <button
                      class="mini ready"
                      type="button"
                      title="Apply without removing"
                      onClick={() => void runOp("Applying stash", () => rpc("stashApply", { repo: state.repo, index: stash.index }))}
                    >
                      Apply
                    </button>
                    <button
                      class="mini ready"
                      type="button"
                      title="Apply and remove"
                      onClick={() =>
                        ask({
                          title: "Pop this stash?",
                          body: "The stash is applied and then removed.",
                          label: "Pop stash",
                          run: () => runOp("Popping stash", () => rpc("stashPop", { repo: state.repo, index: stash.index })),
                        })
                      }
                    >
                      Pop
                    </button>
                    <button
                      class="mini"
                      type="button"
                      onClick={() =>
                        ask({
                          title: "Drop this stash?",
                          body: "The stashed changes are discarded.",
                          label: "Drop stash",
                          danger: true,
                          run: () => runOp("Dropping stash", () => rpc("stashDrop", { repo: state.repo, index: stash.index })),
                        })
                      }
                    >
                      Drop
                    </button>
                  </div>
                </li>
              )}
            </For>
          </ul>
          <Show when={state.stashes.length === 0}>
            <p class="hint">Nothing stashed. Use Stash when you have local changes.</p>
          </Show>
        </Show>
        <Show when={state.sidebar === "remotes"}>
          <ul class="side-list">
            <For each={state.remotes}>
              {(remote) => (
                <li>
                  <div class="stack">
                    <strong>{remote.name}</strong>
                    <span>{remote.fetchUrl}</span>
                  </div>
                  <button class="mini" type="button" onClick={() => void runOp("Fetching", () => rpc("fetch", { repo: state.repo, remote: remote.name }))}>
                    Fetch
                  </button>
                </li>
              )}
            </For>
          </ul>
          <Show when={state.remotes.length === 0}>
            <p class="hint">No remotes. Clone a repository or add one with git remote.</p>
          </Show>
        </Show>
        <Show when={state.sidebar === "worktrees"}>
          <div class="side-tools">
            <button class="btn" type="button" onClick={() => setDialog({ type: "worktree" })}>
              New worktree
            </button>
          </div>
          <ul class="side-list">
            <For each={state.worktrees}>
              {(tree) => (
                <li classList={{ current: tree.current }}>
                  <button type="button" disabled={tree.current} onClick={() => void openRepo(tree.path)}>
                    <strong>{tree.branch ?? "(detached)"}</strong>
                    <span>
                      {tree.short} · {tree.path}
                    </span>
                  </button>
                  <Show when={!tree.current && !tree.bare}>
                    <button
                      class="mini"
                      type="button"
                      onClick={() =>
                        ask({
                          title: "Remove this worktree?",
                          body: `Deletes the worktree registration for ${tree.path}. Use force only if the folder still has uncommitted work.`,
                          label: "Remove",
                          danger: true,
                          run: () =>
                            runOp("Removing worktree", () =>
                              rpc("removeWorktree", { repo: state.repo, path: tree.path, force: true }),
                            ).then(() => loadWorktrees()),
                        })
                      }
                    >
                      Remove
                    </button>
                  </Show>
                </li>
              )}
            </For>
          </ul>
          <Show when={state.worktrees.length === 0}>
            <p class="hint">No worktrees listed.</p>
          </Show>
        </Show>
        <Show when={state.sidebar === "files"}>
          <FileExplorer />
        </Show>
        <Show when={state.sidebar === "submodules"}>
          <div class="side-tools">
            <button
              class="btn"
              type="button"
              onClick={() =>
                void runOp("Updating submodules", () =>
                  rpc("submoduleUpdate", { repo: state.repo }),
                ).then(() => loadSubmodules())
              }
            >
              Update all
            </button>
            <button class="mini" type="button" onClick={() => void loadSubmodules()}>
              Refresh
            </button>
          </div>
          <Show when={state.submodules} fallback={<p class="hint">Loading submodules…</p>}>
            {(info) => (
              <>
                <ul class="side-list">
                  <For each={info().modules}>
                    {(mod) => (
                      <li>
                        <button
                          type="button"
                          title="Open submodule"
                          onClick={() => {
                            if (!state.repo) return;
                            const sep = state.repo.includes("\\") ? "\\" : "/";
                            void openRepo(`${state.repo}${sep}${mod.path}`);
                          }}
                        >
                          <strong>{mod.path}</strong>
                          <span>
                            {mod.short}
                            {mod.describe ? ` · ${mod.describe}` : ""}
                            {mod.status !== "clean" ? ` · ${mod.status}` : ""}
                          </span>
                        </button>
                        <button
                          class="mini"
                          type="button"
                          onClick={() =>
                            void runOp("Updating submodule", () =>
                              rpc("submoduleUpdate", { repo: state.repo, path: mod.path }),
                            ).then(() => loadSubmodules())
                          }
                        >
                          Update
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
                <Show when={info().modules.length === 0}>
                  <p class="hint">No submodules in this repository.</p>
                </Show>
              </>
            )}
          </Show>
        </Show>
        <Show when={state.sidebar === "lfs"}>
          <div class="side-tools">
            <Show when={state.lfs?.installed}>
              <button
                class="btn"
                type="button"
                onClick={() =>
                  void runOp("LFS pull", () => rpc("lfsPull", { repo: state.repo })).then(() => loadLfs())
                }
              >
                Pull
              </button>
              <button
                class="btn"
                type="button"
                onClick={() => void runOp("LFS push", () => rpc("lfsPush", { repo: state.repo })).then(() => loadLfs())}
              >
                Push
              </button>
              <button class="btn" type="button" onClick={() => setDialog({ type: "lfsTrack" })}>
                Track…
              </button>
            </Show>
            <button class="mini" type="button" onClick={() => void loadLfs()}>
              Refresh
            </button>
          </div>
          <Show when={state.lfs} fallback={<p class="hint">Loading LFS…</p>}>
            {(info) => (
              <>
                <Show
                  when={info().installed}
                  fallback={<p class="hint">Git LFS is not installed. Install git-lfs, then refresh.</p>}
                >
                  <p class="hint quiet">{info().version}</p>
                  <h3 class="side-heading">Patterns</h3>
                  <ul class="side-list">
                    <For each={info().patterns ?? []}>
                      {(row) => (
                        <li>
                          <button type="button" disabled>
                            <strong>{row.pattern}</strong>
                            <span>
                              {row.source || ".gitattributes"}
                              {row.lockable ? " · lockable" : ""}
                              {!row.tracked ? " · excluded" : ""}
                            </span>
                          </button>
                          <Show when={row.tracked}>
                            <button
                              class="mini"
                              type="button"
                              onClick={() =>
                                void runOp("Untracking LFS pattern", () =>
                                  rpc("lfsUntrack", { repo: state.repo, pattern: row.pattern }),
                                ).then(() => loadLfs())
                              }
                            >
                              Untrack
                            </button>
                          </Show>
                        </li>
                      )}
                    </For>
                  </ul>
                  <Show when={(info().patterns ?? []).length === 0}>
                    <p class="hint">No track patterns yet.</p>
                  </Show>
                  <h3 class="side-heading">Locks</h3>
                  <ul class="side-list">
                    <For each={info().locks ?? []}>
                      {(lock) => (
                        <li>
                          <button
                            type="button"
                            onClick={() => {
                              selectPath(lock.path, false);
                              setState("selectedCommit", null);
                            }}
                          >
                            <strong>{lock.path}</strong>
                            <span>
                              {lock.owner || "locked"}
                              {lock.lockedAt ? ` · ${lock.lockedAt}` : ""}
                            </span>
                          </button>
                          <button
                            class="mini"
                            type="button"
                            onClick={() =>
                              void runOp("Unlocking LFS file", () =>
                                rpc("lfsUnlock", { repo: state.repo, path: lock.path, force: false }),
                              ).then(() => loadLfs())
                            }
                          >
                            Unlock
                          </button>
                        </li>
                      )}
                    </For>
                  </ul>
                  <Show when={(info().locks ?? []).length === 0}>
                    <p class="hint">No locks recorded locally.</p>
                  </Show>
                  <h3 class="side-heading">Files</h3>
                  <ul class="side-list">
                    <For each={info().files}>
                      {(file) => (
                        <li>
                          <button
                            type="button"
                            onClick={() => {
                              selectPath(file.path, false);
                              setState("selectedCommit", null);
                            }}
                          >
                            <strong>{file.path}</strong>
                            <span>
                              {file.oid.slice(0, 8)}
                              {file.size != null ? ` · ${formatSize(file.size)}` : ""}
                              {file.checkedOut ? "" : " · pointer"}
                            </span>
                          </button>
                          <button
                            class="mini"
                            type="button"
                            onClick={() =>
                              void runOp("Locking LFS file", () =>
                                rpc("lfsLock", { repo: state.repo, path: file.path }),
                              ).then(() => loadLfs())
                            }
                          >
                            Lock
                          </button>
                        </li>
                      )}
                    </For>
                  </ul>
                  <Show when={info().files.length === 0}>
                    <p class="hint">No LFS-tracked files in this repository.</p>
                  </Show>
                </Show>
              </>
            )}
          </Show>
        </Show>
        <Show when={state.sidebar === "reflog"}>
          <ul class="side-list">
            <For each={state.reflog}>
              {(entry) => (
                <li>
                  <button type="button" onClick={() => void selectCommit(entry.hash)}>
                    <strong>{entry.message}</strong>
                    <span>
                      {entry.hash.slice(0, 7)} · {relativeTime(entry.at)}
                    </span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </div>
    </aside>
  );
}
