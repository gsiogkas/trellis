import { createEffect, createSignal, For, Show } from "solid-js";
import { errorText, rpc } from "../api";
import { Icon, type IconName } from "../icons";
import {
  ask,
  autoDraftMessage,
  discardPaths,
  openEditor,
  searchFiles,
  selectPath,
  setState,
  stagePaths,
  state,
  toast,
  unstagePaths,
  showFileHistory,
} from "../store";
import type { TreeEntry } from "../types";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";

export function FileExplorer() {
  const [roots, setRoots] = createSignal<TreeEntry[]>([]);
  const [expanded, setExpanded] = createSignal<Record<string, TreeEntry[]>>({});
  const [loading, setLoading] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const [menu, setMenu] = createSignal<{ x: number; y: number; path: string; kind: "file" | "dir" } | null>(
    null,
  );
  let timer = 0;
  let loadGen = 0;

  async function loadRoot(repo = state.repo) {
    if (!repo) {
      setRoots([]);
      setExpanded({});
      return;
    }
    const gen = ++loadGen;
    setLoading(true);
    try {
      const entries = await rpc<TreeEntry[]>("listTree", { repo, path: "" });
      if (gen !== loadGen || state.repo !== repo) return;
      setRoots(entries);
    } catch (error) {
      if (gen !== loadGen) return;
      toast(errorText(error), "error");
      setRoots([]);
    } finally {
      if (gen === loadGen) setLoading(false);
    }
  }

  async function toggle(dir: TreeEntry) {
    if (expanded()[dir.path]) {
      const next = { ...expanded() };
      delete next[dir.path];
      setExpanded(next);
      return;
    }
    const repo = state.repo;
    if (!repo) return;
    try {
      const kids = await rpc<TreeEntry[]>("listTree", { repo, path: dir.path });
      if (state.repo !== repo) return;
      setExpanded({ ...expanded(), [dir.path]: kids });
    } catch (error) {
      toast(errorText(error), "error");
    }
  }

  createEffect(() => {
    const repo = state.repo;
    setExpanded({});
    setQuery("");
    setMenu(null);
    setState("fileHits", null);
    void loadRoot(repo);
  });

  const searching = () => query().trim().length >= 2;

  function changeFor(path: string) {
    return state.status?.files.find((file) => file.path === path);
  }

  function menuItems(path: string, kind: "file" | "dir"): ContextMenuItem[] {
    const change = changeFor(path);
    const items: ContextMenuItem[] = [];
    if (kind === "file") {
      items.push({
        id: "edit",
        label: "Edit",
        run: () => openEditor(path),
      });
      items.push({
        id: "diff",
        label: "View diff",
        run: () => {
          selectPath(path, !!change?.staged && !change?.unstaged);
          setState("selectedCommit", null);
        },
      });
    } else {
      items.push({
        id: "reveal",
        label: "Select in changes",
        disabled: !change,
        run: () => {
          if (!change) return;
          selectPath(change.path, change.staged && !change.unstaged);
          setState("selectedCommit", null);
        },
      });
    }
    if (kind === "file") {
      items.push({
        id: "history",
        label: "File history",
        run: () => void showFileHistory(path),
      });
    }
    items.push({
      id: "copy",
      label: "Copy path",
      run: () => {
        void navigator.clipboard.writeText(path).then(
          () => toast("Path copied"),
          () => toast("Could not copy path", "error"),
        );
      },
    });
    if (change && !change.conflicted) {
      items.push({ id: "sep1", label: "", separator: true });
      if (change.unstaged || change.untracked) {
        items.push({
          id: "stage",
          label: "Stage",
          run: () => void stagePaths([path]).then(() => autoDraftMessage()),
        });
      }
      if (change.staged) {
        items.push({
          id: "unstage",
          label: "Unstage",
          run: () => void unstagePaths([path]),
        });
      }
      if (change.unstaged || change.staged) {
        items.push({
          id: "discard",
          label: "Discard…",
          danger: true,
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
    return items;
  }

  return (
    <div class="explorer">
      <div class="side-tools dense">
        <div class="search-field">
          <Icon name="search" size={12} />
          <input
            placeholder="Search files"
            value={query()}
            onInput={(event) => {
              const value = event.currentTarget.value;
              setQuery(value);
              window.clearTimeout(timer);
              timer = window.setTimeout(() => void searchFiles(value), 180);
            }}
          />
        </div>
        <button class="mini" type="button" title="Refresh tree" onClick={() => void loadRoot()}>
          Refresh
        </button>
      </div>
      <Show when={searching()}>
        <ul class="tree dense">
          <For each={state.fileHits?.shown ?? []}>
            {(path) => (
              <li>
                <button
                  type="button"
                  class="tree-row"
                  classList={{ selected: state.selectedPath === path }}
                  title="Double-click or right-click for actions"
                  onClick={() => selectPath(path, false)}
                  onDblClick={() => openEditor(path)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setMenu({ x: event.clientX, y: event.clientY, path, kind: "file" });
                  }}
                >
                  <Icon name={fileTypeIcon(path)} size={12} class="type-icon" />
                  <span class="tree-name" title={path}>
                    {path}
                  </span>
                </button>
              </li>
            )}
          </For>
        </ul>
        <Show when={state.fileHits?.truncated}>
          <p class="hint">{state.fileHits?.total} matches. Refine the search.</p>
        </Show>
      </Show>
      <Show when={!searching()}>
        <Show when={loading()}>
          <p class="hint">Loading tree…</p>
        </Show>
        <ul class="tree dense">
          <For each={roots()}>
            {(entry) => (
              <TreeNode
                entry={entry}
                depth={0}
                expanded={expanded()}
                onToggle={toggle}
                onMenu={(event, path, kind) => {
                  event.preventDefault();
                  setMenu({ x: event.clientX, y: event.clientY, path, kind });
                }}
              />
            )}
          </For>
        </ul>
      </Show>
      <Show when={menu()}>
        {(item) => (
          <ContextMenu
            x={item().x}
            y={item().y}
            items={menuItems(item().path, item().kind)}
            onClose={() => setMenu(null)}
          />
        )}
      </Show>
    </div>
  );
}

function TreeNode(props: {
  entry: TreeEntry;
  depth: number;
  expanded: Record<string, TreeEntry[]>;
  onToggle: (entry: TreeEntry) => void;
  onMenu: (event: MouseEvent, path: string, kind: "file" | "dir") => void;
}) {
  const kids = () => props.expanded[props.entry.path];
  const open = () => !!kids();
  const change = () =>
    state.status?.files.find(
      (file) => file.path === props.entry.path || file.path.startsWith(props.entry.path + "/"),
    );
  return (
    <>
      <li>
        <button
          type="button"
          class="tree-row"
          style={{ "padding-left": `${6 + props.depth * 12}px` }}
          classList={{ selected: state.selectedPath === props.entry.path }}
          title={props.entry.kind === "file" ? "Double-click or right-click for actions" : "Right-click for actions"}
          onClick={() => {
            if (props.entry.kind === "dir") props.onToggle(props.entry);
            else {
              selectPath(props.entry.path, false);
              setState("selectedCommit", null);
            }
          }}
          onDblClick={() => {
            if (props.entry.kind === "file") openEditor(props.entry.path);
          }}
          onContextMenu={(event) => {
            props.onMenu(event, props.entry.path, props.entry.kind === "dir" ? "dir" : "file");
          }}
        >
          <Show when={props.entry.kind === "dir"}>
            <Icon name="chevron" size={10} class={open() ? "chev open" : "chev"} />
            <Icon name={open() ? "folderOpen" : "folder"} size={12} class="type-icon" />
          </Show>
          <Show when={props.entry.kind === "file"}>
            <span class="chev-spacer" />
            <Icon name={fileTypeIcon(props.entry.name)} size={12} class="type-icon" />
          </Show>
          <span class="tree-name" title={props.entry.path}>
            {props.entry.name}
          </span>
          <Show when={change()}>{(file) => <em class={"badge " + file().status}>{file().status}</em>}</Show>
        </button>
      </li>
      <Show when={kids()}>
        <For each={kids()}>
          {(child) => (
            <TreeNode
              entry={child}
              depth={props.depth + 1}
              expanded={props.expanded}
              onToggle={props.onToggle}
              onMenu={props.onMenu}
            />
          )}
        </For>
      </Show>
    </>
  );
}

function fileTypeIcon(name: string): IconName {
  const lower = name.toLowerCase();
  if (/\.(png|jpe?g|gif|svg|webp|ico|bmp)$/.test(lower)) return "image";
  if (/\.(sh|bash|zsh|bat|cmd|ps1)$/.test(lower)) return "script";
  if (
    /\.(json|toml|ya?ml|ini|cfg|conf|env)$/.test(lower) ||
    lower === "dockerfile" ||
    lower.startsWith("makefile")
  )
    return "config";
  if (/\.(ts|tsx|js|jsx|mjs|cjs|rs|py|go|c|cc|cpp|h|hpp|java|kt|cs|rb|php|swift)$/.test(lower)) return "code";
  if (/\.(md|txt|rst|adoc)$/.test(lower)) return "file";
  return "file";
}
