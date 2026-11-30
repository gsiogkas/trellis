import { createEffect, createSignal, Show } from "solid-js";
import { errorText, rpc } from "../api";
import { highlightCode, languageFromPath } from "../highlight";
import { refresh, setDialog, setState, state, toast } from "../store";
import type { ConflictSides } from "../types";

export function ConflictMergeForm(props: { path: string }) {
  const [sides, setSides] = createSignal<ConflictSides | null>(null);
  const [draft, setDraft] = createSignal("");
  const [pane, setPane] = createSignal<"ours" | "theirs" | "base" | "result">("result");
  const [loading, setLoading] = createSignal(true);

  async function load() {
    if (!state.repo) return;
    setLoading(true);
    try {
      const next = await rpc<ConflictSides>("conflictSides", { repo: state.repo, path: props.path });
      setSides(next);
      setDraft(next.working || next.ours || next.theirs || "");
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setLoading(false);
    }
  }

  createEffect(() => {
    void load();
  });

  async function take(side: "ours" | "theirs") {
    if (!state.repo) return;
    setState("busy", side === "ours" ? "Keeping current" : "Taking incoming");
    try {
      await rpc("conflictTake", { repo: state.repo, path: props.path, side });
      toast(side === "ours" ? "Kept current (ours)" : "Took incoming (theirs)");
      setDialog(null);
      await refresh();
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setState("busy", null);
    }
  }

  async function save() {
    if (!state.repo) return;
    setState("busy", "Resolving conflict");
    try {
      await rpc("conflictResolve", { repo: state.repo, path: props.path, text: draft() });
      toast("Conflict resolved and staged");
      setDialog(null);
      await refresh();
    } catch (error) {
      toast(errorText(error), "error");
    } finally {
      setState("busy", null);
    }
  }

  const preview = () => {
    const data = sides();
    if (!data) return "";
    if (pane() === "ours") return data.ours ?? "";
    if (pane() === "theirs") return data.theirs ?? "";
    if (pane() === "base") return data.base ?? "";
    return draft();
  };

  return (
    <form
      class="conflict-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <header class="conflict-chrome">
        <div>
          <h2>Merge conflict</h2>
          <p class="hint">
            {props.path}
            {sides()?.truncated ? " · truncated" : ""}
            {sides()?.binary ? " · binary (use Keep / Take)" : ""}
          </p>
        </div>
        <div class="modal-actions">
          <button class="btn" type="button" onClick={() => setDialog(null)}>
            Close
          </button>
          <button class="btn" type="button" disabled={!sides() || !!sides()?.binary} onClick={() => void take("ours")}>
            Keep ours
          </button>
          <button class="btn" type="button" disabled={!sides() || !!sides()?.binary} onClick={() => void take("theirs")}>
            Take theirs
          </button>
          <button class="btn primary" type="submit" disabled={!sides() || !!sides()?.binary || loading()}>
            Save & stage
          </button>
        </div>
      </header>

      <Show when={!loading()} fallback={<p class="hint">Loading conflict sides…</p>}>
        <Show
          when={sides() && !sides()!.binary}
          fallback={<p class="hint">Binary conflict — use Keep ours / Take theirs, or resolve outside Trellis.</p>}
        >
          <div class="segmented conflict-panes">
            <button type="button" aria-pressed={pane() === "ours"} onClick={() => setPane("ours")}>
              Ours
            </button>
            <button type="button" aria-pressed={pane() === "theirs"} onClick={() => setPane("theirs")}>
              Theirs
            </button>
            <button type="button" aria-pressed={pane() === "base"} onClick={() => setPane("base")} disabled={!sides()?.base}>
              Base
            </button>
            <button type="button" aria-pressed={pane() === "result"} onClick={() => setPane("result")}>
              Result
            </button>
          </div>
          <Show
            when={pane() === "result"}
            fallback={
              <pre
                class="conflict-preview"
                innerHTML={highlightCode(preview(), languageFromPath(props.path)) || " "}
              />
            }
          >
            <textarea
              class="conflict-editor"
              value={draft()}
              spellcheck={false}
              onInput={(event) => setDraft(event.currentTarget.value)}
            />
          </Show>
          <div class="row-actions">
            <button
              class="mini"
              type="button"
              disabled={!sides()?.ours}
              onClick={() => {
                setDraft(sides()?.ours ?? "");
                setPane("result");
              }}
            >
              Use ours as result
            </button>
            <button
              class="mini"
              type="button"
              disabled={!sides()?.theirs}
              onClick={() => {
                setDraft(sides()?.theirs ?? "");
                setPane("result");
              }}
            >
              Use theirs as result
            </button>
          </div>
        </Show>
      </Show>
    </form>
  );
}
