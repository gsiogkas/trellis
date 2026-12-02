import { createSignal, onCleanup, Show } from "solid-js";
import { state } from "../store";

/** Compact clickable beginner tip. Hidden when Tips are off in Settings. */
export function Tip(props: {
  title: string;
  body: string;
  class?: string;
}) {
  const [open, setOpen] = createSignal(false);
  let root: HTMLSpanElement | undefined;

  const onDoc = (event: MouseEvent) => {
    if (!open()) return;
    const target = event.target as Node | null;
    if (root && target && !root.contains(target)) setOpen(false);
  };
  document.addEventListener("mousedown", onDoc);
  onCleanup(() => document.removeEventListener("mousedown", onDoc));

  return (
    <Show when={state.beginnerTips}>
      <span
        ref={root}
        class={`tip ${props.class ?? ""}`}
        data-open={open() ? "true" : "false"}
      >
        <button
          type="button"
          class="tip-btn"
          aria-label={`Tip: ${props.title}`}
          aria-expanded={open()}
          title={props.title}
          onClick={(event) => {
            event.stopPropagation();
            setOpen(!open());
          }}
        >
          ?
        </button>
        <Show when={open()}>
          <span class="tip-pop" role="dialog" aria-label={props.title}>
            <strong>{props.title}</strong>
            <p>{props.body}</p>
          </span>
        </Show>
      </span>
    </Show>
  );
}
