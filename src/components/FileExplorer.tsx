import { createSignal, For, onMount, Show } from "solid-js";
import { errorText, rpc } from "../api";
import { Icon, statusIcon } from "../icons";
import { openEditor, searchFiles, selectPath, setState, state, toast } from "../store";
import type { FileChange, TreeEntry } from "../types";

export function FileExplorer() {
  const [roots, setRoots] = createSignal<TreeEntry[]>([]);
  const [expanded, setExpanded] = createSignal<Record<string, TreeEntry[]>>({});
  const [loading, setLoading] = createSignal(false);
  const [query, setQuery] = createSignal("");
  let timer = 0;

  async function loadRoot() {
    if (!state.repo) return;
    setLoading(true);
    try {
      setRoots(await rpc<TreeEntry[]>("listTree", { repo: state.repo, path: "" }));
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setLoading(false);
    }
  }

  async function toggle(dir: TreeEntry) {
    if (expanded()[dir.path]) {
      const next = { ...expanded() };
      delete next[dir.path];
      setExpanded(next);
      return;
    }
    try {
      const kids = await rpc<TreeEntry[]>("listTree", { repo: state.repo, path: dir.path });
      setExpanded({ ...expanded(), [dir.path]: kids });
    } catch (error) {
      toast(errorText(error), "error");
    }
  }

  onMount(() => void loadRoot());

  const searching = () => query().trim().length >= 2;

  return (
    <div class="explorer">
      <div class="side-tools">
        <div class="search-field">
          <Icon name="search" />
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
          <Icon name="refresh" />
        </button>
      </div>
      <Show when={searching()}>
        <ul class="tree">
          <For each={state.fileHits?.shown ?? []}>
            {(path) => (
              <li>
                <button type="button" class="tree-row" onClick={() => selectPath(path, false)}>
                  <Icon name={iconForPath(path)} />
                  <span title={path}>{path}</span>
                </button>
                <button class="mini" type="button" title="Edit" onClick={() => openEditor(path)}>
                  <Icon name="edit" />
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
        <ul class="tree">
          <For each={roots()}>{(entry) => <TreeNode entry={entry} depth={0} expanded={expanded()} onToggle={toggle} />}</For>
        </ul>
      </Show>
    </div>
  );
}

function TreeNode(props: {
  entry: TreeEntry;
  depth: number;
  expanded: Record<string, TreeEntry[]>;
  onToggle: (entry: TreeEntry) => void;
}) {
  const kids = () => props.expanded[props.entry.path];
  const open = () => !!kids();
  const change = () => state.status?.files.find((file) => file.path === props.entry.path || file.path.startsWith(props.entry.path + "/"));
  return (
    <>
      <li>
        <button
          type="button"
          class="tree-row"
          style={{ "padding-left": `${8 + props.depth * 12}px` }}
          classList={{ selected: state.selectedPath === props.entry.path }}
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
        >
          <Show when={props.entry.kind === "dir"}>
            <Icon name="chevron" class={open() ? "chev open" : "chev"} />
            <Icon name={open() ? "folderOpen" : "folder"} />
          </Show>
          <Show when={props.entry.kind === "file"}>
            <span class="chev-spacer" />
            <Icon name={fileGlyph(props.entry.path, change())} />
          </Show>
          <span title={props.entry.path}>{props.entry.name}</span>
          <Show when={change()}>
            {(file) => <em class={"badge " + file().status}>{file().status}</em>}
          </Show>
        </button>
        <Show when={props.entry.kind === "file"}>
          <button class="mini" type="button" title="Edit" onClick={() => openEditor(props.entry.path)}>
            <Icon name="edit" />
          </button>
        </Show>
      </li>
      <Show when={kids()}>
        <For each={kids()}>
          {(child) => (
            <TreeNode entry={child} depth={props.depth + 1} expanded={props.expanded} onToggle={props.onToggle} />
          )}
        </For>
      </Show>
    </>
  );
}

function fileGlyph(path: string, change?: FileChange) {
  if (change) {
    return statusIcon(change.status, {
      conflicted: change.conflicted,
      untracked: change.untracked,
      staged: change.staged,
      unstaged: change.unstaged,
    });
  }
  return iconForPath(path);
}

function iconForPath(path: string) {
  if (path.endsWith("/")) return "folder";
  return "file";
}
