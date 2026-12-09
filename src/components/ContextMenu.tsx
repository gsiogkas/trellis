import { For, onCleanup, onMount, Show } from "solid-js";

export interface ContextMenuItem {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  run?: () => void;
}

export function ContextMenu(props: {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}) {
  let root: HTMLDivElement | undefined;

  onMount(() => {
    const close = () => props.onClose();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    // Capture-phase dismiss must ignore presses inside the menu, or the item
    // click never fires (menu unmounts on pointerdown before click).
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (root && target instanceof Node && root.contains(target)) return;
      close();
    };
    // Next tick so the opening contextmenu event does not immediately dismiss.
    const timer = window.setTimeout(() => {
      window.addEventListener("pointerdown", onPointerDown, true);
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("scroll", close, true);
    }, 0);
    onCleanup(() => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", close, true);
    });
  });

  const left = () => Math.min(props.x, window.innerWidth - 220);
  const top = () => Math.min(props.y, window.innerHeight - 16 - props.items.length * 32);

  return (
    <div
      ref={root}
      class="ctx-menu"
      style={{ left: `${left()}px`, top: `${top()}px` }}
      role="menu"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <For each={props.items}>
        {(item) => (
          <Show
            when={!item.separator}
            fallback={<hr class="ctx-sep" />}
          >
            <button
              type="button"
              role="menuitem"
              classList={{ danger: !!item.danger }}
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled || !item.run) return;
                const run = item.run;
                props.onClose();
                // Defer so confirm/dialog mounts after the menu teardown.
                queueMicrotask(() => run());
              }}
            >
              {item.label}
            </button>
          </Show>
        )}
      </For>
    </div>
  );
}
