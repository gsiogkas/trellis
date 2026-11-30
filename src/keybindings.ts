export interface Keybindings {
  palette: string;
  open: string;
  commit: string;
  commitPush: string;
  refresh: string;
  branch: string;
  stash: string;
  stageHunk: string;
  push: string;
  fetch: string;
  undo: string;
  redo: string;
  openFolder: string;
  openTerminal: string;
  openEditor: string;
}

const DEFAULTS: Keybindings = {
  palette: "mod+k",
  open: "mod+o",
  commit: "mod+enter",
  commitPush: "mod+shift+enter",
  refresh: "mod+r",
  branch: "mod+b",
  stash: "mod+shift+s",
  stageHunk: "mod+shift+a",
  push: "mod+shift+p",
  fetch: "mod+shift+f",
  undo: "mod+z",
  redo: "mod+shift+z",
  openFolder: "mod+shift+o",
  openTerminal: "mod+`",
  openEditor: "mod+e",
};

const STORAGE = "trellis-keybindings";

export function defaultKeybindings(): Keybindings {
  return { ...DEFAULTS };
}

export function loadKeybindings(): Keybindings {
  try {
    const raw = localStorage.getItem(STORAGE);
    if (!raw) return defaultKeybindings();
    const parsed = JSON.parse(raw) as Partial<Keybindings>;
    return { ...DEFAULTS, ...parsed };
  } catch {
    return defaultKeybindings();
  }
}

export function saveKeybindings(bindings: Keybindings) {
  localStorage.setItem(STORAGE, JSON.stringify(bindings));
}

/** Spec like `mod+k`, `ctrl+shift+p`, `f5`, `mod+\``. */
export function matchBinding(event: KeyboardEvent, spec: string | undefined): boolean {
  if (!spec) return false;
  const parts = spec.toLowerCase().split("+").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return false;
  const key = parts[parts.length - 1];
  const wantMod = parts.includes("mod") || parts.includes("ctrl") || parts.includes("cmd");
  const wantShift = parts.includes("shift");
  const wantAlt = parts.includes("alt");
  const meta = event.metaKey || event.ctrlKey;
  if (wantMod !== meta) return false;
  if (wantShift !== event.shiftKey) return false;
  if (wantAlt !== event.altKey) return false;
  const eventKey = event.key.toLowerCase();
  if (key === "enter") return event.key === "Enter";
  if (key === "escape") return event.key === "Escape";
  if (key === "`" || key === "backquote") return event.key === "`" || event.code === "Backquote";
  return eventKey === key;
}
