import { createSignal, For, onMount, Show } from "solid-js";
import { rpc } from "../api";
import { relativeTime } from "../format";
import { Icon, type IconName } from "../icons";
import {
  ask,
  isSnapshotStash,
  loadLfs,
  loadReflog,
  loadRepoStats,
  loadSubmodules,
  loadWorktrees,
  openRepo,
  restoreSnapshot,
  runOp,
  selectCommit,
  selectPath,
  setDialog,
  setHeatmapYears,
  setState,
  stashWorkingCopy,
  state,
  takeSnapshot,
  toast,
} from "../store";
import type { Branch, ReflogEntry, SidebarTab, Stash, TagInfo, WorktreeInfo } from "../types";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import { FileExplorer } from "./FileExplorer";
import { CommitHeatmapView } from "./CommitHeatmap";
import { Tip } from "./Tip";

type SideMenu =
  | { kind: "branch"; x: number; y: number; branch: Branch }
  | { kind: "tag"; x: number; y: number; tag: TagInfo }
  | { kind: "stash"; x: number; y: number; stash: Stash }
  | { kind: "remote"; x: number; y: number; name: string; url: string }
  | { kind: "worktree"; x: number; y: number; tree: WorktreeInfo }
  | { kind: "reflog"; x: number; y: number; entry: ReflogEntry }
  | { kind: "submodule"; x: number; y: number; path: string; status: string };

const TABS: { id: SidebarTab; label: string; icon: IconName }[] = [
  { id: "files", label: "Files", icon: "folder" },
  { id: "branches", label: "Branches", icon: "branch" },
  { id: "tags", label: "Tags", icon: "tag" },
  { id: "stashes", label: "Stashes", icon: "stash" },
  { id: "remotes", label: "Remotes", icon: "remote" },
  { id: "stats", label: "Stats", icon: "stats" },
  { id: "lfs", label: "LFS", icon: "image" },
  { id: "submodules", label: "Submodules", icon: "modules" },
  { id: "worktrees", label: "Worktrees", icon: "worktree" },
  { id: "reflog", label: "Reflog", icon: "history" },
];

export function Sidebar() {
  const [menu, setMenu] = createSignal<SideMenu | null>(null);

  onMount(() => {
    if (state.sidebar === "reflog") void loadReflog();
    if (state.sidebar === "worktrees") void loadWorktrees();
    if (state.sidebar === "lfs") void loadLfs();
    if (state.sidebar === "submodules") void loadSubmodules();
    if (state.sidebar === "stats") void loadRepoStats();
  });

  function menuItems(item: SideMenu): ContextMenuItem[] {
    if (item.kind === "branch") {
      const branch = item.branch;
      return [
        {
          id: "switch",
          label: "Switch to branch",
          disabled: branch.current,
          run: () => void runOp("Switching", () => rpc("switchBranch", { repo: state.repo, name: branch.name })),
        },
        {
          id: "copy",
          label: "Copy name",
          run: () => {
            void navigator.clipboard.writeText(branch.name).then(
              () => toast("Branch name copied"),
              () => toast("Could not copy", "error"),
            );
          },
        },
        {
          id: "rebase",
          label: "Rebase onto…",
          run: () => setDialog({ type: "rebase", onto: branch.name }),
        },
        {
          id: "rename",
          label: "Rename…",
          run: () => setDialog({ type: "renameBranch", name: branch.name }),
        },
        { id: "sep", label: "", separator: true },
        {
          id: "delete",
          label: "Delete…",
          danger: true,
          disabled: branch.current,
          run: () =>
            ask({
              title: `Delete ${branch.name}?`,
              body: "The branch pointer is removed. Commits stay reachable from the reflog until Git prunes them.",
              label: "Delete branch",
              danger: true,
              run: () =>
                runOp("Deleting branch", () =>
                  rpc("deleteBranch", { repo: state.repo, name: branch.name, force: false }),
                ),
            }),
        },
      ];
    }
    if (item.kind === "tag") {
      const tag = item.tag;
      return [
        {
          id: "view",
          label: "View commit",
          run: () => void selectCommit(tag.hash),
        },
        {
          id: "checkout",
          label: "Check out…",
          run: () =>
            ask({
              title: `Check out tag ${tag.name}?`,
              body: "HEAD becomes detached at this tag.",
              label: "Check out",
              run: () => runOp("Checking out", () => rpc("detach", { repo: state.repo, rev: tag.hash })),
            }),
        },
        {
          id: "copy",
          label: "Copy name",
          run: () => {
            void navigator.clipboard.writeText(tag.name).then(
              () => toast("Tag name copied"),
              () => toast("Could not copy", "error"),
            );
          },
        },
        { id: "sep", label: "", separator: true },
        {
          id: "delete",
          label: "Delete…",
          danger: true,
          run: () =>
            ask({
              title: `Delete tag ${tag.name}?`,
              body: "This removes the local tag only.",
              label: "Delete tag",
              danger: true,
              run: () => runOp("Deleting tag", () => rpc("deleteTag", { repo: state.repo, name: tag.name })),
            }),
        },
      ];
    }
    if (item.kind === "stash") {
      const stash = item.stash;
      const snapshot = isSnapshotStash(stash.message);
      return [
        {
          id: "apply",
          label: snapshot ? "Restore snapshot" : "Apply",
          run: () =>
            snapshot
              ? void restoreSnapshot(stash.index)
              : void runOp("Applying stash", () => rpc("stashApply", { repo: state.repo, index: stash.index })),
        },
        {
          id: "pop",
          label: "Pop…",
          run: () =>
            ask({
              title: snapshot ? "Pop this snapshot?" : "Pop this stash?",
              body: "The entry is applied and then removed.",
              label: snapshot ? "Pop snapshot" : "Pop stash",
              run: () => runOp("Popping stash", () => rpc("stashPop", { repo: state.repo, index: stash.index })),
            }),
        },
        { id: "sep", label: "", separator: true },
        {
          id: "drop",
          label: "Drop…",
          danger: true,
          run: () =>
            ask({
              title: snapshot ? "Drop this snapshot?" : "Drop this stash?",
              body: "The parked changes are discarded.",
              label: snapshot ? "Drop snapshot" : "Drop stash",
              danger: true,
              run: () => runOp("Dropping stash", () => rpc("stashDrop", { repo: state.repo, index: stash.index })),
            }),
        },
      ];
    }
    if (item.kind === "remote") {
      return [
        {
          id: "fetch",
          label: "Fetch",
          run: () => void runOp("Fetching", () => rpc("fetch", { repo: state.repo, remote: item.name })),
        },
        {
          id: "copy",
          label: "Copy URL",
          run: () => {
            void navigator.clipboard.writeText(item.url).then(
              () => toast("Remote URL copied"),
              () => toast("Could not copy", "error"),
            );
          },
        },
      ];
    }
    if (item.kind === "worktree") {
      const tree = item.tree;
      return [
        {
          id: "open",
          label: "Open worktree",
          disabled: tree.current,
          run: () => void openRepo(tree.path),
        },
        {
          id: "copy",
          label: "Copy path",
          run: () => {
            void navigator.clipboard.writeText(tree.path).then(
              () => toast("Path copied"),
              () => toast("Could not copy", "error"),
            );
          },
        },
        { id: "sep", label: "", separator: true },
        {
          id: "remove",
          label: "Remove…",
          danger: true,
          disabled: tree.current || tree.bare,
          run: () =>
            ask({
              title: "Remove this worktree?",
              body: `Deletes the worktree registration for ${tree.path}. Use force only if the folder still has uncommitted work.`,
              label: "Remove",
              danger: true,
              run: () =>
                runOp("Removing worktree", () =>
                  rpc("removeWorktree", { repo: state.repo, path: tree.path, force: true }),
                ).then(() => loadWorktrees()),
            }),
        },
      ];
    }
    if (item.kind === "reflog") {
      const entry = item.entry;
      return [
        {
          id: "view",
          label: "View commit",
          run: () => void selectCommit(entry.hash),
        },
        {
          id: "copy",
          label: "Copy hash",
          run: () => {
            void navigator.clipboard.writeText(entry.hash).then(
              () => toast("Hash copied"),
              () => toast("Could not copy", "error"),
            );
          },
        },
        {
          id: "checkout",
          label: "Check out…",
          run: () =>
            ask({
              title: "Check out this reflog entry?",
              body: `${entry.hash.slice(0, 7)} — ${entry.message}\n\nHEAD becomes detached.`,
              label: "Check out",
              run: () => runOp("Checking out", () => rpc("detach", { repo: state.repo, rev: entry.hash })),
            }),
        },
        {
          id: "cherry",
          label: "Cherry-pick…",
          run: () =>
            ask({
              title: "Cherry-pick this commit?",
              body: `${entry.hash.slice(0, 7)} — ${entry.message}`,
              label: "Cherry-pick",
              run: () =>
                runOp("Cherry-picking", () => rpc("cherryPick", { repo: state.repo, rev: entry.hash })),
            }),
        },
      ];
    }
    const path = item.path;
    return [
      {
        id: "open",
        label: "Open submodule",
        run: () => {
          if (!state.repo) return;
          const sep = state.repo.includes("\\") ? "\\" : "/";
          void openRepo(`${state.repo}${sep}${path}`);
        },
      },
      {
        id: "update",
        label: "Update",
        run: () =>
          void runOp("Updating submodule", () =>
            rpc("submoduleUpdate", { repo: state.repo, path }),
          ).then(() => loadSubmodules()),
      },
    ];
  }

  const count = (id: SidebarTab) => {
    if (id === "branches") return state.branches.length || undefined;
    if (id === "tags") return state.tags.length || undefined;
    if (id === "stats") return state.repoStats?.commits || undefined;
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
      <nav class="side-rail" role="tablist" aria-label="Repository views">
        <For each={TABS}>
          {(tab) => (
            <button
              type="button"
              role="tab"
              aria-selected={state.sidebar === tab.id}
              title={count(tab.id) ? `${tab.label} (${count(tab.id)})` : tab.label}
              aria-label={tab.label}
              onClick={() => {
                setState({ sidebar: tab.id, sidebarFilter: "" });
                if (tab.id === "reflog") void loadReflog();
                if (tab.id === "worktrees") void loadWorktrees();
                if (tab.id === "lfs") void loadLfs();
                if (tab.id === "submodules") void loadSubmodules();
                if (tab.id === "stats") void loadRepoStats();
                if (tab.id === "reflog") void loadReflog();
                if (tab.id === "worktrees") void loadWorktrees();
                if (tab.id === "lfs") void loadLfs();
                if (tab.id === "submodules") void loadSubmodules();
              }}
            >
              <Icon name={tab.icon} size={16} />
              <Show when={count(tab.id)}>
                <i class="rail-dot" aria-hidden="true" />
              </Show>
            </button>
          )}
        </For>
      </nav>
      <div class="side-body">
        <header class="side-heading-bar">
          <h2>{TABS.find((tab) => tab.id === state.sidebar)?.label ?? "Files"}</h2>
          <Show when={count(state.sidebar)}>
            {(value) => <em>{value()}</em>}
          </Show>
        </header>
        <Show when={state.sidebar !== "files"}>
          <div class="side-tools dense">
            <label class="search-field">
              <Icon name="search" size={12} />
              <span class="sr">Filter this list</span>
              <input
                placeholder="Filter this list"
                value={state.sidebarFilter}
                onInput={(event) => setState("sidebarFilter", event.currentTarget.value)}
              />
            </label>
          </div>
        </Show>
        <Show when={state.sidebar === "branches"}>
          <div class="side-tools">
            <button class="btn" type="button" onClick={() => setDialog({ type: "branch" })}>
              New branch
            </button>
            <Tip
              title="Branches"
              body="Local branches can be switched or deleted. Remote-tracking names (origin/…) are read-only here — click one to open that commit. Creating a local branch from a remote is safest before you commit."
            />
          </div>
          <ul class="side-list">
            <For each={state.branches.filter((branch) => matchesFilter(branch.name, state.sidebarFilter))}>
              {(branch) => (
                <li classList={{ current: branch.current, remote: !!branch.isRemote }}>
                  <button
                    type="button"
                    disabled={branch.current}
                    onClick={() => {
                      if (branch.isRemote) {
                        void selectCommit(branch.hash);
                        return;
                      }
                      const previous = state.summary?.branch;
                      const target = branch.name;
                      void runOp(
                        "Switching",
                        () => rpc("switchBranch", { repo: state.repo, name: target }),
                        previous
                          ? {
                              label: `Switch to ${target}`,
                              undo: () => rpc("switchBranch", { repo: state.repo, name: previous }),
                              redo: () => rpc("switchBranch", { repo: state.repo, name: target }),
                            }
                          : undefined,
                      );
                    }}
                    onMouseEnter={() => setState("highlightRef", branch.name)}
                    onMouseLeave={() => setState("highlightRef", null)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      if (!branch.isRemote) setMenu({ kind: "branch", x: event.clientX, y: event.clientY, branch });
                    }}
                  >
                    <strong>{branch.name}</strong>
                    <span>{branch.isRemote ? branch.short : (branch.upstream ?? branch.short)}</span>
                  </button>
                  <Show when={!branch.current && !branch.isRemote}>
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
          <Show when={state.branches.length === 0}>
            <p class="hint">No branches yet.</p>
          </Show>
        </Show>
        <Show when={state.sidebar === "tags"}>
          <div class="side-tools">
            <button class="btn" type="button" onClick={() => setDialog({ type: "tag" })}>
              New tag
            </button>
          </div>
          <ul class="side-list">
            <For each={state.tags.filter((tag) => matchesFilter(tag.name, state.sidebarFilter))}>
              {(tag) => (
                <li>
                  <button
                    type="button"
                    onClick={() => void selectCommit(tag.hash)}
                    onMouseEnter={() => setState("highlightRef", tag.name)}
                    onMouseLeave={() => setState("highlightRef", null)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setMenu({ kind: "tag", x: event.clientX, y: event.clientY, tag });
                    }}
                  >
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
        <Show when={state.sidebar === "stats"}>
          <div class="repo-stats">
            <div class="side-heading">
              <strong>Repository</strong>
              <Tip
                title="Repository stats"
                body="Counts cover all refs (local branches, remotes, tags). Merges are commits with 2+ parents. Contributors come from git shortlog. Huge repos may take a moment to tally."
              />
            </div>
            <Show
              when={state.repoStats}
              fallback={<p class="hint">Loading repository stats…</p>}
            >
              {(stats) => (
                <>
                  <div class="stat-grid">
                    <div class="stat-card">
                      <strong>{stats().commits.toLocaleString()}</strong>
                      <span>Commits</span>
                    </div>
                    <div class="stat-card">
                      <strong>{stats().merges.toLocaleString()}</strong>
                      <span>Merges</span>
                    </div>
                    <div class="stat-card">
                      <strong>{stats().contributors.toLocaleString()}</strong>
                      <span>Contributors</span>
                    </div>
                    <div class="stat-card">
                      <strong>{stats().branches.toLocaleString()}</strong>
                      <span>Branches</span>
                    </div>
                    <div class="stat-card">
                      <strong>{stats().remoteBranches.toLocaleString()}</strong>
                      <span>Remote branches</span>
                    </div>
                    <div class="stat-card">
                      <strong>{stats().tags.toLocaleString()}</strong>
                      <span>Tags</span>
                    </div>
                  </div>
                  <Show when={stats().firstCommitAt || stats().lastCommitAt}>
                    <p class="stat-range hint">
                      <Show when={stats().firstCommitAt}>{(at) => <>First {at().slice(0, 10)}</>}</Show>
                      <Show when={stats().firstCommitAt && stats().lastCommitAt}> · </Show>
                      <Show when={stats().lastCommitAt}>{(at) => <>Latest {at().slice(0, 10)}</>}</Show>
                    </p>
                  </Show>
                </>
              )}
            </Show>
            <Show when={state.commitHeatmap}>
              {(heat) => (
                <CommitHeatmapView
                  heat={heat()}
                  years={state.heatmapYears}
                  onYears={(years) => setHeatmapYears(years)}
                />
              )}
            </Show>
          </div>
        </Show>
        <Show when={state.sidebar === "stashes"}>
          <div class="side-tools">
            <button
              class="btn"
              classList={{ ready: !!(state.summary?.dirty || (state.status?.files.length ?? 0) > 0) }}
              type="button"
              disabled={!(state.summary?.dirty || (state.status?.files.length ?? 0) > 0)}
              title="Stash tracked changes"
              onClick={() => void stashWorkingCopy(false)}
            >
              Stash
            </button>
            <button
              class="btn"
              classList={{ ready: !!(state.summary?.dirty || (state.status?.files.length ?? 0) > 0) }}
              type="button"
              disabled={!(state.summary?.dirty || (state.status?.files.length ?? 0) > 0)}
              title="Stash including untracked files"
              onClick={() => void stashWorkingCopy(true)}
            >
              Stash +untracked
            </button>
            <button
              class="btn"
              classList={{ ready: !!(state.summary?.dirty || (state.status?.files.length ?? 0) > 0) }}
              type="button"
              disabled={!(state.summary?.dirty || (state.status?.files.length ?? 0) > 0)}
              title="Save a WIP snapshot and keep working"
              onClick={() => void takeSnapshot()}
            >
              Snapshot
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
            <For
              each={state.stashes.filter(
                (stash) =>
                  matchesFilter(stash.message, state.sidebarFilter) ||
                  matchesFilter(stash.name, state.sidebarFilter) ||
                  (isSnapshotStash(stash.message) && matchesFilter("snapshot", state.sidebarFilter)),
              )}
            >
              {(stash) => {
                const snapshot = () => isSnapshotStash(stash.message);
                const title = () =>
                  snapshot()
                    ? stash.message.replace(/^trellis-snapshot:/, "Snapshot · ")
                    : stash.message;
                return (
                  <li
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setMenu({ kind: "stash", x: event.clientX, y: event.clientY, stash });
                    }}
                  >
                    <div class="stack">
                      <strong>{title()}</strong>
                      <span>
                        {stash.name}
                        {snapshot() ? " · snapshot" : ""}
                        {stash.index === 0 ? " · latest" : ""}
                      </span>
                    </div>
                    <div class="row-actions">
                      <button
                        class="mini ready"
                        type="button"
                        title={snapshot() ? "Restore snapshot (keep entry)" : "Apply without removing"}
                        onClick={() =>
                          snapshot()
                            ? void restoreSnapshot(stash.index)
                            : void runOp("Applying stash", () =>
                                rpc("stashApply", { repo: state.repo, index: stash.index }),
                              )
                        }
                      >
                        {snapshot() ? "Restore" : "Apply"}
                      </button>
                      <button
                        class="mini ready"
                        type="button"
                        title="Apply and remove"
                        onClick={() =>
                          ask({
                            title: snapshot() ? "Pop this snapshot?" : "Pop this stash?",
                            body: "The entry is applied and then removed.",
                            label: snapshot() ? "Pop snapshot" : "Pop stash",
                            run: () =>
                              runOp("Popping stash", () =>
                                rpc("stashPop", { repo: state.repo, index: stash.index }),
                              ),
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
                            title: snapshot() ? "Drop this snapshot?" : "Drop this stash?",
                            body: "The parked changes are discarded.",
                            label: snapshot() ? "Drop snapshot" : "Drop stash",
                            danger: true,
                            run: () =>
                              runOp("Dropping stash", () =>
                                rpc("stashDrop", { repo: state.repo, index: stash.index }),
                              ),
                          })
                        }
                      >
                        Drop
                      </button>
                    </div>
                  </li>
                );
              }}
            </For>
          </ul>
          <Show when={state.stashes.length === 0}>
            <p class="hint">Nothing stashed. Use Stash or Snapshot when you have local changes.</p>
          </Show>
        </Show>
        <Show when={state.sidebar === "remotes"}>
          <ul class="side-list">
            <For
              each={state.remotes.filter(
                (remote) =>
                  matchesFilter(remote.name, state.sidebarFilter) ||
                  matchesFilter(remote.fetchUrl, state.sidebarFilter),
              )}
            >
              {(remote) => (
                <li
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setMenu({
                      kind: "remote",
                      x: event.clientX,
                      y: event.clientY,
                      name: remote.name,
                      url: remote.fetchUrl,
                    });
                  }}
                >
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
                  <button
                    type="button"
                    disabled={tree.current}
                    onClick={() => void openRepo(tree.path)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setMenu({ kind: "worktree", x: event.clientX, y: event.clientY, tree });
                    }}
                  >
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
                          onContextMenu={(event) => {
                            event.preventDefault();
                            setMenu({
                              kind: "submodule",
                              x: event.clientX,
                              y: event.clientY,
                              path: mod.path,
                              status: mod.status,
                            });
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
            <For
              each={state.reflog.filter(
                (entry) =>
                  matchesFilter(entry.message, state.sidebarFilter) ||
                  matchesFilter(entry.hash, state.sidebarFilter),
              )}
            >
              {(entry) => (
                <li>
                  <button
                    type="button"
                    onClick={() => void selectCommit(entry.hash)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setMenu({ kind: "reflog", x: event.clientX, y: event.clientY, entry });
                    }}
                  >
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
      <Show when={menu()}>
        {(item) => (
          <ContextMenu
            x={item().x}
            y={item().y}
            items={menuItems(item())}
            onClose={() => setMenu(null)}
          />
        )}
      </Show>
    </aside>
  );
}

function matchesFilter(value: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return value.toLowerCase().includes(needle);
}
