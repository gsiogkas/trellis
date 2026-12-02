import type { JSX } from "solid-js";

const paths = {
  branch: "M6 3v12M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 0a9 9 0 0 0 9 9m0 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  branchPlus:
    "M6 3v12M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 0a9 9 0 0 0 6.5 8.6M15 18h6M18 15v6M18 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  tag: "M20.6 13.4 12 22l-8.6-8.6A2 2 0 0 1 3 12V4a1 1 0 0 1 1-1h8a2 2 0 0 1 1.4.6l7.2 7.2a2 2 0 0 1 0 2.8zM7.5 7.5h.01",
  stash: "M4 7h16v3H4zm0 5h16v7H4zm4-9v4m8-4v4",
  stashPop: "M4 7h16v3H4zm0 5h16v7H4zm12-9v4M8 14l4 4 4-4",
  snapshot: "M4 8h3l1.5-2h7L17 8h3v11H4zm8 3a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  remote: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 0v20M2 12h20",
  worktree: "M3 7h8v10H3zm10 0h8v4h-8zm0 6h8v4h-8z",
  modules: "M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 3h7v4h-7z",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  folderOpen: "M3 8a2 2 0 0 1 2-2h3l2 2h9a2 2 0 0 1 2 2v1H3zm0 3h18v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6",
  code: "M8 8 4 12l4 4M16 8l4 4-4 4M13 5l-2 14",
  script: "M5 4h10l4 4v12H5zm10 0v4h4M8 12h8M8 16h6",
  image: "M4 5h16v14H4zm3 10 3-4 2 3 3-4 3 5M9 9h.01",
  config: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0-5v2m0 14v2M4.9 6.3l1.4 1.4m11.4 11.4 1.4 1.4M3 12h2m14 0h2M4.9 17.7l1.4-1.4m11.4-11.4 1.4-1.4",
  fetch: "M12 3v12m0 0-4-4m4 4 4-4M5 19h14",
  pull: "M12 3v12m0 0-4-4m4 4 4-4M8 19h8",
  push: "M12 21V9m0 0-4 4m4-4 4 4M8 5h8",
  publish: "M12 19V9m0 0-4 4m4-4 4 4M5 5h14",
  open: "M3 7a2 2 0 0 1 2-2h4l2 2h4a2 2 0 0 1 2 2v1M14 15l3 3m0 0-3 3m3-3H9a4 4 0 0 1 0-8h1",
  console: "M4 5h16v14H4zm4 4 3 3-3 3m5 0h4",
  appearance: "M4 5h16v12H4zm4 15h8M12 17v3",
  commands: "M4 6h16M4 12h10M4 18h16",
  undo: "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-1",
  redo: "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h1",
  staged: "M20 6 9 17l-5-5",
  unstaged: "M12 5v14M5 12h14",
  untracked: "M12 5v14M5 12h14M12 5a7 7 0 0 1 0 14",
  conflict: "M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  modified: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  added: "M12 5v14M5 12h14",
  deleted: "M5 12h14",
  renamed: "M17 8l4 4-4 4M3 12h18",
  history: "M3 12a9 9 0 1 0 9-9M3 5v5h5M12 7v5l3 3",
  stats: "M4 19V9m6 10V5m6 14v-6m6 6V3",
  commit: "M12 3v18M5 8h14M5 16h14",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm10 2-4.3-4.3",
  refresh: "M21 12a9 9 0 1 1-2.6-6.3M21 3v6h-6",
  spark: "M12 3l1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5z",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z",
  chevron: "M9 18l6-6-6-6",
  check: "M20 6 9 17l-5-5",
  discard: "M3 6h18M8 6V4h8v2m-1 0v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V6",
} as const;

export type IconName = keyof typeof paths;

export function Icon(props: {
  name: IconName;
  class?: string;
  title?: string;
  size?: number;
}): JSX.Element {
  const size = () => props.size ?? 14;
  return (
    <svg
      class={"icon " + (props.class ?? "")}
      width={size()}
      height={size()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden={props.title ? undefined : "true"}
      role={props.title ? "img" : undefined}
    >
      {props.title ? <title>{props.title}</title> : null}
      <path d={paths[props.name]} />
    </svg>
  );
}

export function statusIcon(
  status: string,
  flags?: { conflicted?: boolean; untracked?: boolean; staged?: boolean; unstaged?: boolean },
): IconName {
  if (flags?.conflicted) return "conflict";
  if (flags?.untracked || status === "?") return "untracked";
  if (status === "A") return "added";
  if (status === "D") return "deleted";
  if (status === "R" || status === "C") return "renamed";
  if (flags?.staged && !flags.unstaged) return "staged";
  if (flags?.unstaged) return "modified";
  return "file";
}
