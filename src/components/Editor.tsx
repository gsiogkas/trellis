import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { errorText, rpc } from "../api";
import { highlightCode, languageFromPath } from "../highlight";
import { refresh, setCenterMode, setDialog, setState, state, toast } from "../store";
import type { TextFile } from "../types";

export function EditorForm(props: { path?: string; framed?: boolean }) {
  const framed = () => !!props.framed;
  const [path, setPath] = createSignal(props.path ?? state.selectedPath ?? "");
  const [meta, setMeta] = createSignal<TextFile | null>(null);
  const [dirty, setDirty] = createSignal(false);
  const [loading, setLoading] = createSignal(false);
  const [loadedFor, setLoadedFor] = createSignal("");
  const [liveText, setLiveText] = createSignal("");
  let area: HTMLTextAreaElement | undefined;
  let pre: HTMLPreElement | undefined;

  const language = createMemo(() => languageFromPath(path() || meta()?.path || ""));
  const highlighted = createMemo(() => highlightCode(liveText(), language()));

  async function load(target: string) {
    if (!state.repo || !target.trim()) return;
    setLoading(true);
    try {
      const file = await rpc<TextFile>("readFile", { repo: state.repo, path: target.trim() });
      setMeta(file);
      setPath(file.path);
      setDirty(false);
      setLoadedFor(file.path);
      const text = file.binary ? "" : file.text;
      setLiveText(text);
      // Uncontrolled after load so the browser keeps native undo/redo history.
      if (area) area.value = text;
      if (file.binary) toast("Binary files open outside Trellis", "error");
      else if (file.truncated) toast("File truncated for the editor; save is disabled");
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setLoading(false);
    }
  }

  createEffect(() => {
    const next = (props.path ?? (framed() ? state.selectedPath : undefined) ?? "").trim();
    if (next && next !== loadedFor()) void load(next);
  });

  function syncScroll() {
    if (!area || !pre) return;
    pre.scrollTop = area.scrollTop;
    pre.scrollLeft = area.scrollLeft;
  }

  function close() {
    if (framed()) setCenterMode("diff");
    else setDialog(null);
  }

  async function save() {
    if (!state.repo || !meta()?.writable || meta()?.binary) return;
    const body = area?.value ?? "";
    setState("busy", "Saving file");
    try {
      await rpc("writeFile", { repo: state.repo, path: path(), text: body });
      setDirty(false);
      toast("Saved");
      await refresh({ silent: true });
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setState("busy", null);
    }
  }

  function onEditorKey(event: KeyboardEvent) {
    const meta = event.metaKey || event.ctrlKey;
    if (!meta) return;
    const key = event.key.toLowerCase();
    if (key === "s") {
      event.preventDefault();
      event.stopPropagation();
      void save();
      return;
    }
    // Let the browser handle undo/redo on the uncontrolled textarea.
    // Stop app-level shortcuts from stealing them.
    if (key === "z" || key === "y") {
      event.stopPropagation();
    }
  }

  return (
    <form
      class="editor-form"
      classList={{ framed: framed() }}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <header class="editor-chrome">
        <div>
          <h2>Edit file</h2>
          <Show when={meta()}>
            {(file) => (
              <p class="hint">
                {file().size} bytes
                {file().binary ? " · binary" : ""}
                {file().truncated ? " · truncated" : ""}
                {dirty() ? " · unsaved" : ""}
                {language() !== "plain" ? ` · ${language()}` : ""}
                {" · "}
                <kbd>Ctrl+S</kbd> save · <kbd>Ctrl+Z</kbd> undo
              </p>
            )}
          </Show>
        </div>
        <div class="modal-actions">
          <button class="btn" type="button" onClick={close}>
            {framed() ? "Back to Diff" : "Close"}
          </button>
          <button class="btn primary" type="submit" disabled={!meta()?.writable || meta()?.binary || !dirty()}>
            Save
          </button>
        </div>
      </header>
      <label class="editor-path">
        <span class="sr">Path</span>
        <div class="row-actions">
          <input
            name="path"
            value={path()}
            placeholder="relative/path.txt"
            onInput={(event) => setPath(event.currentTarget.value)}
          />
          <button class="btn" type="button" onClick={() => void load(path())} disabled={loading()}>
            Open
          </button>
        </div>
      </label>
      <div class="editor-frame">
        <pre
          class="editor-highlight"
          ref={(el) => {
            pre = el;
            onCleanup(() => {
              if (pre === el) pre = undefined;
            });
          }}
          aria-hidden="true"
          innerHTML={highlighted() || " "}
        />
        <textarea
          ref={(el) => {
            area = el;
            onCleanup(() => {
              if (area === el) area = undefined;
            });
          }}
          class="editor-area"
          disabled={!meta() || meta()?.binary || !meta()?.writable}
          spellcheck={false}
          onKeyDown={onEditorKey}
          onScroll={syncScroll}
          onInput={(event) => {
            setDirty(true);
            setLiveText(event.currentTarget.value);
            syncScroll();
          }}
        />
      </div>
    </form>
  );
}
