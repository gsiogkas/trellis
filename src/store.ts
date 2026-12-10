import { createEffect, createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import { errorText, quitApp, rpc } from "./api";
import type {
  AssistResponse,
  AssistSettings,
  GitEngineStatus,
  CommitFile,
  CommitRow,
  ConfirmRequest,
  DialogRequest,
  Blame,
  CenterMode,
  Diff,
  EditorPlacement,
  PullMode,
  ToolbarSize,
  WorkspaceMode,
  FileList,
  ImageDiff,
  BisectState,
  LfsStatus,
  ProviderInfo,
  SubmoduleStatus,
  PullRequest,
  RecentRepo,
  ReflogEntry,
  RepoStats,
  CommitHeatmap,
  RepoTab,
  SearchMode,
  GraphState,
  LogPage,
  TrustReport,
  SidebarTab,
  Snapshot,
  UndoEntry,
  WatchStamp,
  WorkProfile,
  WorktreeInfo,
} from "./types";
import { defaultContextWidth, defaultSidebarWidth } from "./uiScale";
import { searchArgs } from "./search";
import { migrateStorage } from "./storage";

// Before any loader below reads a setting (docs/stability.md).
migrateStorage(localStorage);

export const THEMES = ["dark", "light", "slate", "forest"] as const;
export type ThemeId = (typeof THEMES)[number];
export const TOOLBAR_SIZES = ["compact", "comfortable", "large"] as const;
export const PULL_MODES = ["default", "ff", "ff-only", "rebase", "fetch"] as const;

function loadTheme(): ThemeId {
  const saved = localStorage.getItem("trellis-theme");
  return (THEMES as readonly string[]).includes(saved ?? "") ? (saved as ThemeId) : "dark";
}

function loadEditorPlacement(): EditorPlacement {
  const saved = localStorage.getItem("trellis-editor-placement");
  return saved === "modal" ? "modal" : "frame";
}

function loadToolbarSize(): ToolbarSize {
  const saved = localStorage.getItem("trellis-toolbar-size");
  return (TOOLBAR_SIZES as readonly string[]).includes(saved ?? "") ? (saved as ToolbarSize) : "large";
}

function loadBeginnerTips(): boolean {
  const saved = localStorage.getItem("trellis-beginner-tips");
  return saved !== "0" && saved !== "false" && saved !== "off";
}

function loadHeatmapYears(): number {
  const n = Number(localStorage.getItem("trellis-heatmap-years") || "1");
  return [1, 2, 3, 5, 10].includes(n) ? n : 1;
}

function loadPullMode(): PullMode {
  const saved = localStorage.getItem("trellis-pull-mode");
  return (PULL_MODES as readonly string[]).includes(saved ?? "") ? (saved as PullMode) : "default";
}

function loadRepoTabs(): RepoTab[] {
  try {
    const raw = localStorage.getItem("trellis-repo-tabs");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RepoTab[];
    return Array.isArray(parsed)
      ? parsed.filter((tab) => tab && typeof tab.path === "string" && tab.path.trim())
      : [];
  } catch {
    return [];
  }
}

function loadProfiles(): WorkProfile[] {
  try {
    const raw = localStorage.getItem("trellis-profiles");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WorkProfile[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadActiveProfile(): string | null {
  return localStorage.getItem("trellis-active-profile");
}

function loadPx(key: string, fallback: number, min: number, max: number): number {
  const raw = Number(localStorage.getItem(key));
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

function loadSidebarWidth(): number {
  const saved = localStorage.getItem("trellis-sidebar-width");
  const fallback = defaultSidebarWidth();
  if (saved === null) return fallback;
  return loadPx("trellis-sidebar-width", fallback, 160, 560);
}

function loadContextWidth(): number {
  const saved = localStorage.getItem("trellis-context-width");
  const fallback = defaultContextWidth();
  if (saved === null) return fallback;
  return loadPx("trellis-context-width", fallback, 220, 640);
}

export const [state, setState] = createStore({
  repo: null as string | null,
  summary: null as Snapshot["summary"] | null,
  status: null as Snapshot["status"] | null,
  commits: [] as CommitRow[],
  branches: [] as Snapshot["branches"],
  tags: [] as Snapshot["tags"],
  remotes: [] as Snapshot["remotes"],
  stashes: [] as Snapshot["stashes"],
  reflog: [] as ReflogEntry[],
  worktrees: [] as WorktreeInfo[],
  repoStats: null as RepoStats | null,
  commitHeatmap: null as CommitHeatmap | null,
  lfs: null as LfsStatus | null,
  bisect: null as BisectState | null,
  submodules: null as SubmoduleStatus | null,
  recent: [] as RecentRepo[],
  commitFiles: [] as CommitFile[],
  filesLoading: false,
  fileHits: null as FileList | null,
  selectedCommit: null as string | null,
  compareBase: null as string | null,
  compareTip: null as string | null,
  selectedPath: null as string | null,
  diffStaged: false,
  diff: null as Diff | null,
  diffLoading: false,
  diffNonce: 0,
  imageDiff: null as ImageDiff | null,
  imageDiffLoading: false,
  centerMode: "diff" as CenterMode,
  workspaceMode: "work" as WorkspaceMode,
  editorPlacement: loadEditorPlacement() as EditorPlacement,
  toolbarSize: loadToolbarSize() as ToolbarSize,
  beginnerTips: loadBeginnerTips(),
  heatmapYears: loadHeatmapYears(),
  pullMode: loadPullMode() as PullMode,
  sidebarWidth: loadSidebarWidth(),
  contextWidth: loadContextWidth(),
  historyDetailRatio: loadPx("trellis-history-detail", 38, 20, 60) / 100,
  highlightRef: null as string | null,
  ghostBranch: null as string | null,
  sidebarFilter: "",
  commitSubject: "",
  commitBody: "",
  repoTabs: loadRepoTabs() as RepoTab[],
  undoStack: [] as UndoEntry[],
  redoStack: [] as UndoEntry[],
  pullRequests: [] as PullRequest[],
  diffWholeFile: false,
  diffSplit: localStorage.getItem("trellis-diff-split") === "1",
  profiles: loadProfiles() as WorkProfile[],
  activeProfileId: loadActiveProfile() as string | null,
  blame: null as Blame | null,
  blameLoading: false,
  /** Pinned start commits, lane state and "is there more" for history paging. */
  logTips: [] as string[],
  logKey: "",
  logState: null as GraphState | null,
  logMore: false,
  logAll: true,
  query: "",
  searchMode: "message" as SearchMode,
  searchHits: null as CommitRow[] | null,
  sidebar: "files" as SidebarTab,
  theme: loadTheme() as ThemeId,
  busy: null as string | null,
  toast: null as { kind: "info" | "error"; text: string } | null,
  palette: false,
  paletteQuery: "",
  assistText: "",
  assistKind: "explain" as "commit" | "explain",
  providers: [] as ProviderInfo[],
  assistSettings: null as AssistSettings | null,
  gitEngine: null as GitEngineStatus | null,
  loading: false,
  serverOk: null as boolean | null,
  version: "",
  commitMessage: "", // kept in sync with subject + body for assist/draft
  amend: false,
  watchToken: "",
  changePicks: {} as Record<string, true>,
  messageEdited: false,
  messageSuggested: false,
});

export const [confirm, setConfirm] = createSignal<ConfirmRequest | null>(null);
export const [dialog, setDialog] = createSignal<DialogRequest | null>(null);

let diffGen = 0;
let toastTimer = 0;

export function toast(text: string, kind: "info" | "error" = "info") {
  window.clearTimeout(toastTimer);
  setState("toast", { kind, text });
  toastTimer = window.setTimeout(() => setState("toast", null), kind === "error" ? 8000 : 4200);
}

export function bindEffects() {
  createEffect(() => {
    document.documentElement.dataset.theme = state.theme;
    localStorage.setItem("trellis-theme", state.theme);
  });

  createEffect(() => {
    localStorage.setItem("trellis-editor-placement", state.editorPlacement);
  });

  createEffect(() => {
    localStorage.setItem("trellis-toolbar-size", state.toolbarSize);
    document.documentElement.dataset.toolbar = state.toolbarSize;
  });

  createEffect(() => {
    localStorage.setItem("trellis-beginner-tips", state.beginnerTips ? "1" : "0");
    document.documentElement.dataset.tips = state.beginnerTips ? "on" : "off";
  });

  createEffect(() => {
    localStorage.setItem("trellis-heatmap-years", String(state.heatmapYears));
  });

  createEffect(() => {
    localStorage.setItem("trellis-pull-mode", state.pullMode);
  });

  createEffect(() => {
    localStorage.setItem("trellis-repo-tabs", JSON.stringify(state.repoTabs));
  });

  createEffect(() => {
    localStorage.setItem("trellis-profiles", JSON.stringify(state.profiles));
  });

  createEffect(() => {
    if (state.activeProfileId) localStorage.setItem("trellis-active-profile", state.activeProfileId);
    else localStorage.removeItem("trellis-active-profile");
  });

  createEffect(() => {
    localStorage.setItem("trellis-sidebar-width", String(state.sidebarWidth));
  });

  createEffect(() => {
    localStorage.setItem("trellis-context-width", String(state.contextWidth));
  });

  createEffect(() => {
    localStorage.setItem("trellis-history-detail", String(Math.round(state.historyDetailRatio * 100)));
  });

  createEffect(() => {
    const repo = state.repo;
    const path = state.selectedPath;
    const rev = state.selectedCommit;
    const compareBase = state.compareBase;
    const compareTip = state.compareTip;
    const staged = state.diffStaged;
    const mode = state.centerMode;
    state.diffNonce;
    if (!repo || !path) {
      setState({
        diff: null,
        diffLoading: false,
        imageDiff: null,
        imageDiffLoading: false,
        blame: null,
        blameLoading: false,
      });
      return;
    }
    if (mode === "edit" || mode === "terminal") {
      return;
    }
    const gen = ++diffGen;
    if (mode === "blame") {
      setState({ blameLoading: true, diffLoading: false, diff: null, imageDiff: null, imageDiffLoading: false });
      rpc<Blame>("blame", { repo, path, rev: compareTip ?? rev })
        .then((blame) => {
          if (gen === diffGen) setState({ blame, blameLoading: false });
        })
        .catch((error) => {
          if (gen !== diffGen) return;
          setState({ blame: null, blameLoading: false });
          toast(errorText(error), "error");
        });
      return;
    }
    setState({ diffLoading: true, blame: null, blameLoading: false });
    const diffReq =
      compareBase && compareTip
        ? rpc<Diff>("diffRange", { repo, base: compareBase, tip: compareTip, path })
        : rpc<Diff>("diff", { repo, path, rev, staged: rev ? false : staged });
    diffReq
      .then((diff) => {
        if (gen === diffGen) setState({ diff, diffLoading: false });
      })
      .catch((error) => {
        if (gen !== diffGen) return;
        setState({ diff: null, diffLoading: false });
        toast(errorText(error), "error");
      });
    if (isImagePath(path) && !(compareBase && compareTip)) {
      setState({ imageDiffLoading: true, imageDiff: null });
      rpc<ImageDiff>("imageDiff", { repo, path, rev, staged: rev ? false : staged })
        .then((imageDiff) => {
          if (gen === diffGen) setState({ imageDiff, imageDiffLoading: false });
        })
        .catch((error) => {
          if (gen !== diffGen) return;
          setState({ imageDiff: null, imageDiffLoading: false });
          toast(errorText(error), "error");
        });
    } else {
      setState({ imageDiff: null, imageDiffLoading: false });
    }
  });
}

export function isImagePath(path: string) {
  return /\.(png|jpe?g|gif|webp|bmp|svg|ico)$/i.test(path);
}

export async function probeServer() {
  try {
    const info = await rpc<{ version: string }>("version");
    setState({ serverOk: true, version: info.version });
  } catch {
    setState("serverOk", false);
  }
}

export async function loadRecent() {
  try {
    setState("recent", await rpc<RecentRepo[]>("recent"));
  } catch {
    setState("recent", []);
  }
}

export async function loadAssistMeta() {
  try {
    const [providers, assistSettings] = await Promise.all([
      rpc<ProviderInfo[]>("providers"),
      rpc<AssistSettings>("assistSettings"),
    ]);
    setState({ providers, assistSettings });
  } catch {
    /* assist is optional until a repo is open */
  }
}

/** Ask whether to open a repository whose own config or hooks can run commands. */
function confirmTrust(path: string, report: TrustReport): Promise<boolean> {
  const shown = report.risks.slice(0, 12).map((risk) => {
    const value = risk.value.length > 160 ? `${risk.value.slice(0, 157)}…` : risk.value;
    return risk.kind === "hook" ? `• hook ${risk.name}: ${value}` : `• ${risk.name} = ${value}`;
  });
  if (report.risks.length > shown.length) shown.push(`• …and ${report.risks.length - shown.length} more`);
  return new Promise((resolve) => {
    ask({
      title: "Trust this repository?",
      body:
        `${path}\n\nIts own Git settings can run these commands when Trellis reads or changes it ` +
        `(some, like core.fsmonitor, as soon as it opens):\n\n${shown.join("\n")}\n\n` +
        "Open it only if you trust where this folder came from. Trellis remembers your answer " +
        "and asks again if these commands change.",
      label: "Trust and open",
      cancelLabel: "Don't open",
      danger: true,
      run: async () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}

export async function openRepo(path: string, options: { quitOnCancel?: boolean } = {}) {
  const trimmed = path.trim();
  if (!trimmed) {
    toast("Enter a folder path first", "error");
    return;
  }
  const previous = state.repo;
  const previousSummary = state.summary;
  setState({ loading: true, busy: "Opening repository" });
  try {
    const top = await rpc<string>("discover", { path: trimmed });
    // Before anything runs `git status`: the repository's own config or hooks
    // may run commands (core.fsmonitor runs on status). Ask first.
    const trust = await rpc<TrustReport>("repoTrust", { repo: top });
    if (!trust.trusted) {
      setState({ loading: false, busy: null });
      if (!(await confirmTrust(top, trust))) {
        if (options.quitOnCancel) await quitApp();
        return;
      }
      await rpc("trustRepo", { repo: top, fingerprint: trust.fingerprint });
      setState({ loading: true, busy: "Opening repository" });
    }
    await rpc("remember", { path: top });
    const name = top.split(/[/\\]/).filter(Boolean).pop() || top;
    const tabs = state.repoTabs.some((tab) => tab.path === top)
      ? state.repoTabs
      : [...state.repoTabs.filter((tab) => tab.path !== top), { path: top, name }];
    // Clear the previous workspace immediately so a late refresh for the old
    // repo cannot leave stale history/files on screen.
    setState({
      repo: top,
      repoTabs: tabs,
      summary: null,
      status: null,
      commits: [],
      branches: [],
      tags: [],
      remotes: [],
      stashes: [],
      selectedCommit: null,
      selectedPath: null,
      commitFiles: [],
      filesLoading: false,
      fileHits: null,
      searchHits: null,
      query: "",
      logTips: [],
      logKey: "",
      logState: null,
      logMore: false,
      diff: null,
      imageDiff: null,
      blame: null,
      lfs: null,
      bisect: null,
      submodules: null,
      worktrees: [],
      repoStats: null,
      commitHeatmap: null,
      reflog: [],
      watchToken: "",
      changePicks: {},
      commitMessage: "",
      commitSubject: "",
      commitBody: "",
      messageEdited: false,
      messageSuggested: false,
      workspaceMode: "work",
      centerMode: "diff",
      highlightRef: null,
      ghostBranch: null,
      sidebarFilter: "",
      assistText: "",
      pullRequests: [],
      undoStack: previous === top ? state.undoStack : [],
      redoStack: previous === top ? state.redoStack : [],
    });
    await refresh();
    if (state.repo !== top) return;
    await autoDraftMessage();
    await loadRecent();
    void loadPullRequests();
    if (state.sidebar === "lfs") await loadLfs();
    if (state.sidebar === "submodules") await loadSubmodules();
    if (state.sidebar === "worktrees") await loadWorktrees();
    if (state.sidebar === "reflog") await loadReflog();
    if (state.sidebar === "stats") await loadRepoStats();
    setDialog(null);
  } catch (error) {
    setState({
      repo: previous,
      summary: previousSummary,
    });
    const message = errorText(error);
    if (isNotGitRepoMessage(message)) {
      ask({
        title: "Not a Git repository",
        body: options.quitOnCancel
          ? `${trimmed} is not a Git repository.\n\nInitialize one here (branch main), or quit?`
          : `${trimmed} is not a Git repository.\n\nInitialize a new repository here with main as the first branch?`,
        label: "Initialize",
        cancelLabel: options.quitOnCancel ? "Quit" : "Cancel",
        onCancel: options.quitOnCancel ? () => void quitApp() : undefined,
        run: async () => {
          setDialog(null);
          setState("busy", "Initializing");
          try {
            const top = await rpc<string>("init", { path: trimmed });
            await openRepo(top);
          } catch (initError) {
            toast(errorText(initError), "error");
            if (options.quitOnCancel) await quitApp();
          } finally {
            setState("busy", null);
          }
        },
      });
    } else {
      toast(message, "error");
      if (options.quitOnCancel) await quitApp();
    }
  } finally {
    setState({ loading: false, busy: null });
  }
}

/** Open a path from `trellis .` / file-manager launch; Quit if the folder is not a repo. */
export async function openLaunchPath(path: string) {
  await openRepo(path, { quitOnCancel: true });
}

function isNotGitRepoMessage(message: string) {
  const lower = message.toLowerCase();
  return lower.includes("not a git repository") || lower.includes("not a git repo");
}

function isGitBusyMessage(message: string) {
  const lower = message.toLowerCase();
  return (
    (lower.includes("git is busy") && lower.includes("lock")) ||
    lower.includes("another git process seems to be running") ||
    (lower.includes(".lock") && (lower.includes("unable to create") || lower.includes("file exists")))
  );
}

export async function refresh(options: { silent?: boolean; watchToken?: string } = {}) {
  const repo = state.repo;
  if (!repo) return;
  const inherited = state.busy;
  if (!options.silent && !inherited) setState("busy", "Refreshing");
  try {
    const snap = await rpc<Snapshot>("workspace", {
      repo,
      limit: FIRST_PAGE,
      all: state.logAll,
    });
    if (state.repo !== repo) return;
    const selectedStillThere =
      state.selectedPath &&
      (state.selectedCommit
        ? state.commitFiles.some((file) => file.path === state.selectedPath)
        : snap.status.files.some((file) => file.path === state.selectedPath));
    let watchToken = options.watchToken ?? state.watchToken;
    if (options.watchToken === undefined) {
      try {
        watchToken = (await rpc<WatchStamp>("watchStamp", { repo })).token;
      } catch {
        /* stamp is best-effort for auto-refresh */
      }
    }
    if (state.repo !== repo) return;
    const livePaths = new Set(snap.status.files.map((file) => file.path));
    const nextPicks: Record<string, true> = {};
    for (const path of Object.keys(state.changePicks)) {
      if (livePaths.has(path) && state.changePicks[path]) nextPicks[path] = true;
    }
    // Refreshes fetch only the first page. While no ref moved (same key), the
    // walk is identical, so pages loaded further down stay valid.
    const logKey = `${state.logAll ? "all" : "head"}\n${snap.logRefsKey}`;
    const keepTail = logKey === state.logKey && state.commits.length > snap.commits.length && !!state.logState;
    setState({
      summary: snap.summary,
      status: snap.status,
      commits: keepTail ? [...snap.commits, ...state.commits.slice(snap.commits.length)] : snap.commits,
      logTips: keepTail ? state.logTips : snap.logTips,
      logKey,
      logState: keepTail ? state.logState : snap.logState,
      logMore: keepTail ? state.logMore : snap.logMore,
      branches: snap.branches,
      tags: snap.tags,
      remotes: snap.remotes,
      stashes: snap.stashes,
      selectedPath: selectedStillThere ? state.selectedPath : null,
      changePicks: nextPicks,
      watchToken,
    });
    if (state.selectedCommit) {
      await loadCommitFiles(state.selectedCommit);
    }
    if (state.repo !== repo) return;
    if (state.sidebar === "reflog") await loadReflog();
    if (state.sidebar === "worktrees") await loadWorktrees();
    if (state.sidebar === "submodules") await loadSubmodules();
    if (state.sidebar === "stats") await loadRepoStats();
    if (snap.summary.bisectInProgress) await loadBisect();
    else setState("bisect", null);
  } catch (error) {
    if (state.repo !== repo) return;
    const message = errorText(error);
    // Auto-refresh must not spam when another git holds a lock; manual refresh still tells the user.
    if (options.silent && isGitBusyMessage(message)) return;
    if (!options.silent) toast(message, "error");
  } finally {
    if (!options.silent && !inherited && state.repo === repo) setState("busy", null);
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

/** Long-poll `.git` changes (plus periodic worktree stamp) until `stop` is set. */
export async function runWatchLoop(stop: { stopped: boolean }) {
  while (!stop.stopped) {
    const repo = state.repo;
    if (!repo || state.busy || state.loading || document.hidden) {
      await sleep(400);
      continue;
    }
    try {
      const stamp = await rpc<WatchStamp>("watchWait", { repo, timeoutMs: 5000 });
      if (stop.stopped || state.repo !== repo) continue;
      if (!state.watchToken) {
        setState("watchToken", stamp.token);
        continue;
      }
      if (stamp.token !== state.watchToken) {
        await refresh({ silent: true, watchToken: stamp.token });
      }
    } catch {
      if (stop.stopped) break;
      await sleep(1500);
    }
  }
}

export async function pollWatch() {
  const repo = state.repo;
  if (!repo || state.busy || state.loading || document.hidden) return;
  try {
    const stamp = await rpc<WatchStamp>("watchStamp", { repo });
    if (state.repo !== repo) return;
    if (!state.watchToken) {
      setState("watchToken", stamp.token);
      return;
    }
    if (stamp.token !== state.watchToken) {
      await refresh({ silent: true, watchToken: stamp.token });
    }
  } catch {
    /* ignore transient poll failures */
  }
}

/** History rows fetched by a refresh; scrolling fetches the rest in larger pages. */
const FIRST_PAGE = 300;
const MORE_PAGE = 1000;
/** Rows kept in memory (about 2.6 KB each, measured). Beyond this, search (message / code / file) reaches the rest. */
export const MAX_LOADED_COMMITS = 100_000;

/** Append the next history page, continuing the graph lanes from the last one. */
export async function loadMore() {
  const repo = state.repo;
  if (!repo || state.searchHits || !state.logMore || !state.logState) return;
  if (state.commits.length >= MAX_LOADED_COMMITS) return;
  const key = state.logKey;
  const skip = state.commits.length;
  try {
    const page = await rpc<LogPage>("logPage", {
      repo,
      all: state.logAll,
      tips: state.logTips,
      skip,
      limit: MORE_PAGE,
      state: state.logState,
    });
    // A refresh that reset the list (refs moved, branch toggle) wins.
    if (state.repo !== repo || state.logKey !== key || state.commits.length !== skip) return;
    setState({ commits: [...state.commits, ...page.commits], logState: page.state, logMore: page.more });
  } catch (error) {
    toast(errorText(error), "error");
  }
}

export async function runOp(label: string, action: () => Promise<unknown>, undoable?: Omit<UndoEntry, "id" | "label"> & { label?: string }) {
  setState("busy", label);
  try {
    const result = await action();
    if (typeof result === "string" && result.trim() && result.trim() !== "done") {
      toast(result.trim().slice(0, 280), "info");
    }
    if (undoable?.undo) {
      pushUndo({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        label: undoable.label ?? label,
        undo: undoable.undo,
        redo: undoable.redo,
      });
    }
    await refresh();
    setState("diffNonce", state.diffNonce + 1);
  } catch (error) {
    const message = errorText(error);
    toast(message, "error");
    // Avoid a follow-up refresh pile-up while another git still holds the lock.
    if (!isGitBusyMessage(message)) {
      await refresh({ silent: true }).catch(() => undefined);
    }
  } finally {
    setState("busy", null);
  }
}

export function pushUndo(entry: UndoEntry) {
  setState({
    undoStack: [...state.undoStack.slice(-39), entry],
    redoStack: [],
  });
}

export async function performUndo() {
  const stack = state.undoStack;
  const entry = stack[stack.length - 1];
  if (!entry || !state.repo) return;
  setState("undoStack", stack.slice(0, -1));
  setState("busy", `Undo · ${entry.label}`);
  try {
    await entry.undo();
    if (entry.redo) {
      setState("redoStack", [...state.redoStack, entry]);
    }
    await refresh();
    toast(`Undid ${entry.label}`);
  } catch (error) {
    setState("undoStack", [...state.undoStack, entry]);
    toast(errorText(error), "error");
  } finally {
    setState("busy", null);
  }
}

export async function performRedo() {
  const stack = state.redoStack;
  const entry = stack[stack.length - 1];
  if (!entry?.redo || !state.repo) return;
  setState("redoStack", stack.slice(0, -1));
  setState("busy", `Redo · ${entry.label}`);
  try {
    await entry.redo();
    setState("undoStack", [...state.undoStack, entry]);
    await refresh();
    toast(`Redid ${entry.label}`);
  } catch (error) {
    setState("redoStack", [...state.redoStack, entry]);
    toast(errorText(error), "error");
  } finally {
    setState("busy", null);
  }
}

export function closeRepoTab(path: string) {
  const next = state.repoTabs.filter((tab) => tab.path !== path);
  setState("repoTabs", next);
  if (state.repo !== path) return;
  if (next.length === 0) {
    setState({
      repo: null,
      summary: null,
      status: null,
      commits: [],
      undoStack: [],
      redoStack: [],
      pullRequests: [],
    });
    return;
  }
  const fallback = next[next.length - 1];
  void openRepo(fallback.path);
}

export async function loadPullRequests() {
  if (!state.repo) {
    setState("pullRequests", []);
    return;
  }
  try {
    const rows = await rpc<PullRequest[]>("listPrs", { repo: state.repo, limit: 30 });
    if (state.repo) setState("pullRequests", rows);
  } catch {
    if (state.repo) setState("pullRequests", []);
  }
}

export function saveProfile(profile: WorkProfile) {
  const exists = state.profiles.some((item) => item.id === profile.id);
  setState(
    "profiles",
    exists
      ? state.profiles.map((item) => (item.id === profile.id ? profile : item))
      : [...state.profiles, profile],
  );
}

export function deleteProfile(id: string) {
  setState(
    "profiles",
    state.profiles.filter((item) => item.id !== id),
  );
  if (state.activeProfileId === id) setState("activeProfileId", null);
}

export async function applyProfile(id: string) {
  const profile = state.profiles.find((item) => item.id === id);
  if (!profile || !state.repo) return;
  await runOp("Applying profile", () =>
    rpc("setIdentity", {
      repo: state.repo,
      name: profile.userName,
      email: profile.email,
      local: profile.local,
    }),
  );
  setState("activeProfileId", id);
}

export async function commitAndPush() {
  if (!state.repo) return;
  await commitNow();
  if (!state.repo || !state.summary?.upstream) {
    setDialog({ type: "push" });
    return;
  }
  await runOp("Pushing", () =>
    rpc("push", { repo: state.repo, setUpstream: false, force: false, forceWithLease: false, tags: false }),
  );
}

export async function stagePaths(paths: string[], label = "Staging") {
  if (!state.repo || paths.length === 0) return;
  const repo = state.repo;
  const copy = [...paths];
  await runOp(label, () => rpc("stage", { repo, paths: copy }), {
    label: copy.length === 1 ? `Stage ${copy[0]}` : `Stage ${copy.length} files`,
    undo: () => rpc("unstage", { repo, paths: copy }),
    redo: () => rpc("stage", { repo, paths: copy }),
  });
}

export async function unstagePaths(paths: string[], label = "Unstaging") {
  if (!state.repo || paths.length === 0) return;
  const repo = state.repo;
  const copy = [...paths];
  await runOp(label, () => rpc("unstage", { repo, paths: copy }), {
    label: copy.length === 1 ? `Unstage ${copy[0]}` : `Unstage ${copy.length} files`,
    undo: () => rpc("stage", { repo, paths: copy }),
    redo: () => rpc("unstage", { repo, paths: copy }),
  });
}

export async function stageAllChanges() {
  if (!state.repo) return;
  const repo = state.repo;
  const copy = (state.status?.files ?? [])
    .filter((file) => file.unstaged || file.untracked)
    .map((file) => file.path);
  if (copy.length === 0) {
    await runOp("Staging", () => rpc("stageAll", { repo }));
    return;
  }
  await stagePaths(copy, "Staging");
}

export async function unstageAllChanges() {
  if (!state.repo) return;
  const repo = state.repo;
  const copy = (state.status?.files ?? []).filter((file) => file.staged).map((file) => file.path);
  if (copy.length === 0) {
    await runOp("Unstaging", () => rpc("unstageAll", { repo }));
    return;
  }
  await unstagePaths(copy, "Unstaging");
}

export async function discardPaths(paths: string[]) {
  if (!state.repo || paths.length === 0) return;
  const repo = state.repo;
  const copy = [...paths];
  // Park only these paths in a stash so Undo can restore them.
  await runOp(
    "Discarding",
    async () => {
      await rpc("stashPush", {
        repo,
        message: `trellis-undo-discard:${copy.join(",")}`,
        includeUntracked: true,
        paths: copy,
      });
      return "discarded";
    },
    {
      label: copy.length === 1 ? `Discard ${copy[0]}` : `Discard ${copy.length} files`,
      undo: () => rpc("stashPop", { repo, index: 0 }),
    },
  );
}

export async function stashWorkingCopy(includeUntracked: boolean) {
  if (!state.repo) return;
  const repo = state.repo;
  await runOp("Stashing", () => rpc("stashPush", { repo, includeUntracked }), {
    label: "Stash",
    undo: () => rpc("stashPop", { repo, index: 0 }),
    redo: () => rpc("stashPush", { repo, includeUntracked }),
  });
}

const SNAPSHOT_PREFIX = "trellis-snapshot:";

export function isSnapshotStash(message: string) {
  return message.startsWith(SNAPSHOT_PREFIX);
}

export async function takeSnapshot(note?: string) {
  if (!state.repo) return;
  const repo = state.repo;
  const label = `${SNAPSHOT_PREFIX}${note?.trim() || new Date().toISOString().replace(/\.\d+Z$/, "Z")}`;
  await runOp("Saving snapshot", async () => {
    await rpc("stashPush", { repo, message: label, includeUntracked: true });
    await rpc("stashApply", { repo, index: 0 });
    return "Snapshot saved (WIP kept)";
  }, {
    label: "Snapshot",
    undo: () => rpc("stashDrop", { repo, index: 0 }),
  });
}

export async function restoreSnapshot(index: number) {
  if (!state.repo) return;
  const repo = state.repo;
  await runOp("Restoring snapshot", () => rpc("stashApply", { repo, index }));
}

export function setWorkspaceMode(mode: WorkspaceMode) {
  if (mode === "work") {
    selectWorkingCopy();
    return;
  }
  setState({
    workspaceMode: "history",
    centerMode: state.centerMode === "terminal" ? "terminal" : "timeline",
  });
  if (!state.selectedCommit && state.commits[0]) {
    void selectCommit(state.commits[0].hash);
  }
}

export function selectWorkingCopy() {
  setState({
    workspaceMode: "work",
    selectedCommit: null,
    compareBase: null,
    compareTip: null,
    commitFiles: [],
    filesLoading: false,
    selectedPath: null,
    diffStaged: false,
    changePicks: {},
    centerMode: state.centerMode === "terminal" ? "terminal" : "diff",
  });
}

export function clearCompare() {
  setState({ compareBase: null, compareTip: null });
}

export async function openUpstreamDiff() {
  if (!state.repo || !state.summary?.upstream) {
    toast("No upstream to compare", "error");
    return;
  }
  const repo = state.repo;
  const base = state.summary.upstream;
  const tip = "HEAD";
  setState({
    workspaceMode: "history",
    selectedCommit: null,
    compareBase: base,
    compareTip: tip,
    filesLoading: true,
    centerMode: "diff",
  });
  try {
    const files = await rpc<CommitFile[]>("rangeFiles", { repo, base, tip });
    setState({
      commitFiles: files,
      filesLoading: false,
      selectedPath: files[0]?.path ?? null,
      diffStaged: false,
    });
    if (files.length === 0) toast("Already in sync with upstream");
  } catch (error) {
    setState({ filesLoading: false, compareBase: null, compareTip: null });
    toast(errorText(error), "error");
  }
}

export async function selectCommit(hash: string) {
  if (state.selectedCommit === hash) {
    // Clicking the active commit again clears the selection and commit actions.
    setState({
      selectedCommit: null,
      compareBase: null,
      compareTip: null,
      commitFiles: [],
      filesLoading: false,
      selectedPath: null,
      ghostBranch: null,
    });
    return;
  }
  // Keep Diff/Blame/Edit/Terminal if the user is already reading a file surface;
  // otherwise prefer the wide Timeline canvas in History.
  const nextMode =
    state.centerMode === "terminal"
      ? "terminal"
      : state.centerMode === "diff" || state.centerMode === "blame" || state.centerMode === "edit"
        ? state.centerMode
        : "timeline";
  setState({
    workspaceMode: "history",
    selectedCommit: hash,
    compareBase: null,
    compareTip: null,
    selectedPath: null,
    diffStaged: false,
    commitFiles: [],
    filesLoading: true,
    centerMode: nextMode,
    ghostBranch: null,
  });
  await Promise.all([loadCommitFiles(hash), loadGhostBranch(hash)]);
}

export function openTimeline() {
  setState({ workspaceMode: "history", centerMode: "timeline" });
}

async function loadCommitFiles(hash: string) {
  if (!state.repo) return;
  try {
    const files = await rpc<CommitFile[]>("commitFiles", { repo: state.repo, rev: hash });
    if (state.selectedCommit !== hash) return;
    setState("commitFiles", files);
    const still = state.selectedPath && files.some((file) => file.path === state.selectedPath);
    if (!still && files[0]) setState("selectedPath", files[0].path);
  } catch (error) {
    toast(errorText(error), "error");
  } finally {
    if (state.selectedCommit === hash) setState("filesLoading", false);
  }
}

export function selectPath(path: string, staged: boolean) {
  if (state.selectedPath === path && state.diffStaged === staged) {
    // Clicking the active file again clears the selection (Blame/Edit deactivate).
    setState({ selectedPath: null });
    return;
  }
  setState({ selectedPath: path, diffStaged: staged });
}

export function clearPathSelection() {
  setState({ selectedPath: null });
}

export function clearChangePicks() {
  if (Object.keys(state.changePicks).length === 0) return;
  setState("changePicks", {});
}

export async function searchHistory() {
  if (!state.repo) return;
  const text = state.query.trim();
  if (!text) {
    setState("searchHits", null);
    return;
  }
  setState("busy", state.searchMode === "file" ? "Loading file history" : "Searching");
  try {
    const hits = await rpc<CommitRow[]>("log", {
      repo: state.repo,
      ...searchArgs(state.searchMode, text, state.logAll),
    });
    setState("searchHits", hits);
  } catch (error) {
    toast(errorText(error), "error");
  } finally {
    setState("busy", null);
  }
}

export function clearQuery() {
  setState({ query: "", searchHits: null, searchMode: "message" });
}

export function setSearchMode(mode: SearchMode) {
  setState({ searchMode: mode, searchHits: null });
}

/** Commits that touched `path`, following renames, in the History list. */
export async function showFileHistory(path: string) {
  setState({
    workspaceMode: "history",
    searchMode: "file",
    query: path,
    searchHits: null,
  });
  await searchHistory();
}

export async function loadReflog() {
  if (!state.repo) return;
  try {
    setState("reflog", await rpc<ReflogEntry[]>("reflog", { repo: state.repo, limit: 80 }));
  } catch (error) {
    toast(errorText(error), "error");
  }
}

/** Git refuses `worktree remove` without --force when the folder has local changes. */
function isDirtyWorktreeError(message: string) {
  const lower = message.toLowerCase();
  return lower.includes("modified or untracked files") || lower.includes("use --force");
}

/**
 * Remove a linked worktree. Tries a plain `git worktree remove` first, which
 * refuses when the folder has uncommitted or untracked files; only then asks
 * whether to delete it anyway.
 */
export function removeWorktree(tree: WorktreeInfo) {
  const branch = tree.branch ? ` Branch ${tree.branch} is kept.` : "";
  ask({
    title: "Remove this worktree?",
    body: `Deletes the folder ${tree.path} and unregisters it.${branch} If the folder has uncommitted or untracked files, Trellis stops and asks again.`,
    label: "Remove",
    danger: true,
    run: async () => {
      const repo = state.repo;
      if (!repo) return;
      setState("busy", "Removing worktree");
      try {
        await rpc("removeWorktree", { repo, path: tree.path, force: false });
        toast("Worktree removed");
      } catch (error) {
        const message = errorText(error);
        if (!isDirtyWorktreeError(message)) {
          toast(message, "error");
          return;
        }
        ask({
          title: "Delete the worktree with its changes?",
          body: `${tree.path} has uncommitted or untracked files. Removing it anyway deletes them; this cannot be undone.`,
          label: "Delete with changes",
          danger: true,
          run: () =>
            runOp("Removing worktree", () => rpc("removeWorktree", { repo, path: tree.path, force: true })).then(() =>
              loadWorktrees(),
            ),
        });
      } finally {
        setState("busy", null);
        await loadWorktrees();
      }
    },
  });
}

export async function loadWorktrees() {
  if (!state.repo) return;
  try {
    setState("worktrees", await rpc<WorktreeInfo[]>("worktrees", { repo: state.repo }));
  } catch (error) {
    toast(errorText(error), "error");
  }
}

export async function loadLfs() {
  if (!state.repo) return;
  try {
    setState("lfs", await rpc<LfsStatus>("lfsStatus", { repo: state.repo }));
  } catch (error) {
    toast(errorText(error), "error");
  }
}

export async function loadBisect() {
  if (!state.repo) return;
  try {
    setState("bisect", await rpc<BisectState>("bisectState", { repo: state.repo }));
  } catch (error) {
    toast(errorText(error), "error");
  }
}

export async function loadSubmodules() {
  if (!state.repo) return;
  try {
    setState("submodules", await rpc<SubmoduleStatus>("submoduleStatus", { repo: state.repo }));
  } catch (error) {
    toast(errorText(error), "error");
  }
}

export async function loadRepoStats(years?: number) {
  if (!state.repo) return;
  const span = years ?? state.heatmapYears;
  try {
    const [stats, heatmap] = await Promise.all([
      rpc<RepoStats>("repoStats", { repo: state.repo }),
      rpc<CommitHeatmap>("commitHeatmap", { repo: state.repo, years: span }),
    ]);
    if (!state.repo) return;
    setState({ repoStats: stats, commitHeatmap: heatmap, heatmapYears: span });
  } catch (error) {
    toast(errorText(error), "error");
  }
}

export async function searchFiles(query: string) {
  if (!state.repo) return;
  if (query.trim().length < 2) {
    setState("fileHits", null);
    return;
  }
  try {
    setState("fileHits", await rpc<FileList>("listFiles", { repo: state.repo, query, limit: 200 }));
  } catch (error) {
    toast(errorText(error), "error");
  }
}

export async function draftMessage(
  provider: "heuristic" | "openai",
  kind: "commit" | "explain" | "insight",
) {
  if (!state.repo) return;
  setState({
    busy: provider === "openai" ? "Asking the model" : kind === "insight" ? "Reading repository" : "Drafting",
    assistKind: kind === "commit" ? "commit" : "explain",
  });
  try {
    const result = await rpc<AssistResponse>("assist", {
      repo: state.repo,
      kind,
      stagedOnly: kind === "commit",
      provider,
    });
    setState("assistText", result.text);
    if (kind === "commit") {
      applyCommitDraft(result.text, true);
      toast(result.usedNetwork ? "Model draft inserted" : "Local draft inserted");
    } else if (kind === "insight") {
      setDialog({ type: "insight" });
    } else {
      setDialog({ type: "explain" });
    }
  } catch (error) {
    toast(errorText(error), "error");
  } finally {
    setState("busy", null);
  }
}

/** Fill the commit box from staged files unless the user already typed a message. */
export async function autoDraftMessage(force = false) {
  if (!state.repo) return;
  if (!force && state.messageEdited) return;
  const staged = (state.status?.files ?? []).filter((file) => file.staged && !file.conflicted);
  if (staged.length === 0) {
    if (force) toast("Stage files before suggesting a message", "error");
    return;
  }
  try {
    const result = await rpc<AssistResponse>("assist", {
      repo: state.repo,
      kind: "commit",
      stagedOnly: true,
      provider: "heuristic",
    });
    applyCommitDraft(result.text, false);
  } catch (error) {
    if (force) toast(errorText(error), "error");
  }
}

export function applyCommitDraft(text: string, edited: boolean) {
  const parts = splitCommitMessage(text);
  setState({
    commitMessage: composeCommitMessage(parts.subject, parts.body),
    commitSubject: parts.subject,
    commitBody: parts.body,
    messageEdited: edited,
    messageSuggested: !edited,
  });
}

export function setCommitSubject(subject: string) {
  setState({
    commitSubject: subject,
    commitMessage: composeCommitMessage(subject, state.commitBody),
    messageEdited: true,
    messageSuggested: false,
  });
}

export function setCommitBody(body: string) {
  setState({
    commitBody: body,
    commitMessage: composeCommitMessage(state.commitSubject, body),
    messageEdited: true,
    messageSuggested: false,
  });
}

export function composeCommitMessage(subject: string, body: string): string {
  const head = subject.trimEnd();
  const rest = body.replace(/^\n+/, "").trimEnd();
  return rest ? `${head}\n\n${rest}` : head;
}

export function splitCommitMessage(text: string): { subject: string; body: string } {
  const normalized = text.replace(/\r\n/g, "\n");
  const idx = normalized.indexOf("\n");
  if (idx < 0) return { subject: normalized, body: "" };
  const subject = normalized.slice(0, idx);
  const body = normalized.slice(idx + 1).replace(/^\n/, "");
  return { subject, body };
}

export function toggleChangePick(path: string) {
  const next = { ...state.changePicks };
  if (next[path]) delete next[path];
  else next[path] = true;
  setState("changePicks", next);
}

/** Select or clear picks for a path set (section / select-all). */
export function setChangePicks(paths: string[], selected: boolean) {
  if (paths.length === 0) return;
  const next = { ...state.changePicks };
  for (const path of paths) {
    if (selected) next[path] = true;
    else delete next[path];
  }
  setState("changePicks", next);
}

export function openEditor(path?: string) {
  const target = path ?? state.selectedPath ?? undefined;
  if (state.editorPlacement === "modal") {
    setDialog({ type: "editor", path: target });
    return;
  }
  if (target) {
    setState({
      selectedPath: target,
      selectedCommit: null,
      centerMode: "edit",
    });
  } else {
    setState("centerMode", "edit");
  }
}

export function openTerminal() {
  setState("centerMode", "terminal");
}

export function setCenterMode(mode: CenterMode) {
  setState("centerMode", mode);
}

export function setDiffSplit(on: boolean) {
  setState("diffSplit", on);
  localStorage.setItem("trellis-diff-split", on ? "1" : "0");
}

export function setEditorPlacement(placement: EditorPlacement) {
  setState("editorPlacement", placement);
}

export function setToolbarSize(size: ToolbarSize) {
  setState("toolbarSize", size);
}

export function setBeginnerTips(on: boolean) {
  setState("beginnerTips", on);
}

export function setHeatmapYears(years: number) {
  const span = [1, 2, 3, 5, 10].includes(years) ? years : 1;
  setState("heatmapYears", span);
  if (state.sidebar === "stats" && state.repo) void loadRepoStats(span);
}

export function setSidebarWidth(px: number) {
  setState("sidebarWidth", Math.min(560, Math.max(160, Math.round(px))));
}

export function setContextWidth(px: number) {
  setState("contextWidth", Math.min(640, Math.max(220, Math.round(px))));
}

export function setHistoryDetailRatio(ratio: number) {
  setState("historyDetailRatio", Math.min(0.6, Math.max(0.2, ratio)));
}

export async function saveAssist(settings: AssistSettings) {
  const saved = await rpc<AssistSettings>("saveAssistSettings", { ...settings });
  setState("assistSettings", saved);
  await loadAssistMeta();
  toast("Assist settings saved");
  setDialog(null);
}

export async function loadGitEngine() {
  try {
    const status = await rpc<GitEngineStatus>("gitEngine", {});
    setState("gitEngine", status);
    if (status.needsChoice) {
      setDialog({ type: "gitEngine" });
    }
    return status;
  } catch {
    return null;
  }
}

export async function chooseGitEngine(backend: "system" | "libgit") {
  const status = await rpc<GitEngineStatus>("chooseGitEngine", { backend });
  setState("gitEngine", status);
  toast(status.detail);
  setDialog(null);
  return status;
}

export function toggleTheme() {
  const index = THEMES.indexOf(state.theme as ThemeId);
  const next = THEMES[(index + 1) % THEMES.length];
  setState("theme", next);
}

export function setTheme(theme: ThemeId) {
  setState("theme", theme);
}

export function ask(request: ConfirmRequest) {
  setConfirm(request);
}

export function setPullMode(mode: PullMode) {
  setState("pullMode", mode);
}

export function setHighlightRef(name: string | null) {
  setState("highlightRef", name);
}

export async function loadGhostBranch(rev: string | null) {
  if (!state.repo || !rev) {
    setState("ghostBranch", null);
    return;
  }
  try {
    const name = await rpc<string | null>("containingBranch", { repo: state.repo, rev });
    if (state.selectedCommit === rev) setState("ghostBranch", name);
  } catch {
    if (state.selectedCommit === rev) setState("ghostBranch", null);
  }
}

export async function commitNow() {
  if (!state.repo) return;
  const message = composeCommitMessage(state.commitSubject || state.commitMessage, state.commitBody);
  const amend = state.amend;
  const repo = state.repo;
  await runOp(
    "Committing",
    async () => {
      const text = await rpc<string>("commit", { repo, message, amend });
      setState({
        commitMessage: "",
        commitSubject: "",
        commitBody: "",
        amend: false,
        messageEdited: false,
        messageSuggested: false,
        changePicks: {},
      });
      return text;
    },
    amend
      ? undefined
      : {
          label: "Commit",
          undo: () => rpc("undoLastCommit", { repo }),
        },
  );
}
