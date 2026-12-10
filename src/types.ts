export interface Summary {
  path: string;
  name: string;
  branch: string | null;
  detached: boolean;
  head: string | null;
  headShort: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  dirty: boolean;
  conflicted: boolean;
  rebaseInProgress?: boolean;
  mergeInProgress?: boolean;
  cherryPickInProgress?: boolean;
  bisectInProgress?: boolean;
  gpgSign?: boolean;
  signingFormat?: string;
  signingKey?: string | null;
}

export interface PullRequest {
  number: number;
  title: string;
  url: string;
  state: string;
  isDraft: boolean;
  headRefName: string;
  baseRefName: string;
  author: string;
}

export interface SparseStatus {
  enabled: boolean;
  cone: boolean;
  patterns: string[];
}

export interface ForgeStatus {
  ghAvailable: boolean;
  ghVersion: string | null;
  detail: string;
}

export interface BisectState {
  inProgress: boolean;
  current: string | null;
  currentShort: string | null;
  subject: string | null;
  stepsLeft: number | null;
  firstBad: string | null;
  log: string;
}

export interface RebaseCommit {
  hash: string;
  short: string;
  subject: string;
}

export interface RebaseStep {
  hash: string;
  action: string;
  subject: string;
}

export interface RebaseState {
  inProgress: boolean;
  headName: string | null;
}

export interface FileChange {
  path: string;
  oldPath: string | null;
  status: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  conflicted: boolean;
}

export interface Status {
  files: FileChange[];
}

export interface RefChip {
  name: string;
  kind: string;
}

export interface Fork {
  from: number;
  to: number;
  color: number;
}

export interface GraphRow {
  lane: number;
  color: number;
  columns: number;
  top: Array<number | null>;
  bottom: Array<number | null>;
  forks: Fork[];
}

export interface CommitRow {
  hash: string;
  short: string;
  parents: string[];
  author: string;
  email: string;
  at: string;
  subject: string;
  refs: RefChip[];
  graph: GraphRow;
}

export interface Branch {
  name: string;
  hash: string;
  short: string;
  upstream: string | null;
  current: boolean;
  at: string;
  isRemote?: boolean;
}

export interface RepoStats {
  commits: number;
  merges: number;
  contributors: number;
  branches: number;
  remoteBranches: number;
  tags: number;
  firstCommitAt: string | null;
  lastCommitAt: string | null;
}

export interface HeatmapDay {
  date: string;
  count: number;
}

export interface CommitHeatmap {
  days: HeatmapDay[];
  max: number;
  from: string;
  to: string;
  years: number;
}

export interface DayCommit {
  hash: string;
  short: string;
  subject: string;
  author: string;
  at: string;
}

export interface TagInfo {
  name: string;
  hash: string;
  short: string;
  at: string;
}

export interface Remote {
  name: string;
  fetchUrl: string;
  pushUrl: string;
}

export interface Stash {
  index: number;
  name: string;
  message: string;
  hash: string;
}

export interface ReflogEntry {
  selector: string;
  message: string;
  hash: string;
  at: string;
}

export interface DiffLine {
  kind: string;
  text: string;
  oldNo: number | null;
  newNo: number | null;
}

export interface DiffHunk {
  header: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: DiffLine[];
}

export interface DiffFile {
  path: string;
  oldPath: string | null;
  binary: boolean;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
}

export interface Diff {
  files: DiffFile[];
  truncated: boolean;
}

export interface CommitFile {
  path: string;
  oldPath: string | null;
  status: string;
}

export interface FileList {
  total: number;
  shown: string[];
  truncated: boolean;
}

/** Lane state between history pages (crates/trellis-core/src/graph.rs). Opaque to the UI. */
export interface GraphState {
  lanes: Array<string | null>;
  colors: number[];
  nextColor: number;
}

/** One page of history from `logPage`. */
export interface LogPage {
  commits: CommitRow[];
  tips: string[];
  refsKey: string;
  state: GraphState;
  more: boolean;
}

export interface Snapshot {
  summary: Summary;
  status: Status;
  /** First history page; `logTips` / `logState` continue it via `logPage`. */
  commits: CommitRow[];
  logTips: string[];
  logRefsKey: string;
  logState: GraphState;
  logMore: boolean;
  branches: Branch[];
  tags: TagInfo[];
  remotes: Remote[];
  stashes: Stash[];
}

export interface WatchStamp {
  token: string;
}

export interface BlameLine {
  line: number;
  text: string;
  hash: string;
  short: string;
  author: string;
  at: string;
  subject: string;
}

export interface Blame {
  path: string;
  rev: string | null;
  lines: BlameLine[];
  truncated: boolean;
}

export interface TreeEntry {
  name: string;
  path: string;
  kind: string;
}

export interface TextFile {
  path: string;
  text: string;
  binary: boolean;
  truncated: boolean;
  size: number;
  writable: boolean;
}

export interface ConflictSides {
  path: string;
  base: string | null;
  ours: string | null;
  theirs: string | null;
  working: string;
  binary: boolean;
  truncated: boolean;
}

export interface Identity {
  name: string;
  email: string;
  localName: boolean;
  localEmail: boolean;
}

export interface RepoTab {
  path: string;
  name: string;
}

export interface UndoEntry {
  id: string;
  label: string;
  undo: () => Promise<unknown>;
  redo?: () => Promise<unknown>;
}

export interface WorkProfile {
  id: string;
  name: string;
  userName: string;
  email: string;
  local: boolean;
}

export interface PrCheck {
  name: string;
  state: string;
  bucket: string;
  link: string;
}

export interface ImageBlob {
  label: string;
  mime: string;
  base64: string;
  size: number;
  truncated: boolean;
}

export interface ImageDiff {
  path: string;
  mime: string;
  before: ImageBlob | null;
  after: ImageBlob | null;
}

export interface WorktreeInfo {
  path: string;
  head: string;
  short: string;
  branch: string | null;
  bare: boolean;
  locked: boolean;
  prunable: boolean;
  current: boolean;
}

export interface AssistSettings {
  provider: string;
  baseUrl: string;
  model: string;
  apiKeyEnv: string;
}

export interface GitEngineStatus {
  backend: string;
  preferred: string;
  systemGitAvailable: boolean;
  systemGitVersion: string | null;
  libgitAvailable: boolean;
  needsChoice: boolean;
  installUrl: string;
  detail: string;
}

export interface ProviderInfo {
  id: string;
  name: string;
  available: boolean;
  network: boolean;
  detail: string;
}

export interface AssistResponse {
  provider: string;
  text: string;
  usedNetwork: boolean;
}

export interface RecentRepo {
  path: string;
  name: string;
  openedAt: number;
}

export interface LfsFile {
  path: string;
  oid: string;
  size: number | null;
  checkedOut: boolean;
}

export interface LfsPattern {
  pattern: string;
  source: string;
  tracked: boolean;
  lockable: boolean;
}

export interface LfsLock {
  id: string;
  path: string;
  owner: string;
  lockedAt: string;
}

export interface LfsStatus {
  installed: boolean;
  version: string | null;
  files: LfsFile[];
  patterns?: LfsPattern[];
  locks?: LfsLock[];
}

export interface SubmoduleInfo {
  path: string;
  hash: string;
  short: string;
  status: string;
  describe: string | null;
}

export interface SubmoduleStatus {
  modules: SubmoduleInfo[];
}

export interface ShellResult {
  code: number;
  stdout: string;
  stderr: string;
  truncated: boolean;
  cwd: string;
}

export type CenterMode = "diff" | "blame" | "edit" | "terminal" | "timeline";
export type WorkspaceMode = "work" | "history";
export type EditorPlacement = "frame" | "modal";
/** Toolbar / ribbon density. Default is large (labeled icons). */
export type ToolbarSize = "compact" | "comfortable" | "large";
/** Pull behavior remembered in Settings / toolbar. */
export type PullMode = "default" | "ff" | "ff-only" | "rebase" | "fetch";

export type SidebarTab =
  | "branches"
  | "tags"
  | "stashes"
  | "remotes"
  | "files"
  | "reflog"
  | "worktrees"
  | "lfs"
  | "submodules"
  | "stats";

export interface ConfirmRequest {
  title: string;
  body: string;
  label: string;
  danger?: boolean;
  /** Defaults to Cancel. */
  cancelLabel?: string;
  onCancel?: () => void | Promise<void>;
  run: () => Promise<void>;
}

export type DialogRequest =
  | { type: "open" }
  | { type: "branch" }
  | { type: "renameBranch"; name: string }
  | { type: "tag" }
  | { type: "clone" }
  | { type: "init"; path?: string }
  | { type: "explain" }
  | { type: "settings" }
  | { type: "gitEngine" }
  | { type: "pullRequests" }
  | { type: "sparse" }
  | { type: "worktree" }
  | { type: "editor"; path?: string }
  | { type: "insight" }
  | { type: "rebase"; onto?: string }
  | { type: "bisect" }
  | { type: "lfsTrack" }
  | { type: "push" }
  | { type: "conflict"; path: string }
  | { type: "profiles" };

/** What the History search box matches: commit messages, code changes (`-S`), or one file's history. */
export type SearchMode = "message" | "code" | "file";

/** A repository setting or hook that can run a command (see crates/trellis-core/src/trust.rs). */
export interface TrustRisk {
  kind: "config" | "hook";
  name: string;
  value: string;
}

export interface TrustReport {
  trusted: boolean;
  risks: TrustRisk[];
  fingerprint: string;
}
