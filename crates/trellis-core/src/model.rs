use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub path: String,
    pub name: String,
    pub branch: Option<String>,
    pub detached: bool,
    pub head: Option<String>,
    pub head_short: Option<String>,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub dirty: bool,
    pub conflicted: bool,
    #[serde(default)]
    pub rebase_in_progress: bool,
    #[serde(default)]
    pub merge_in_progress: bool,
    #[serde(default)]
    pub cherry_pick_in_progress: bool,
    #[serde(default)]
    pub bisect_in_progress: bool,
    /// `commit.gpgsign` is enabled.
    #[serde(default)]
    pub gpg_sign: bool,
    /// Configured signing format: `openpgp`, `ssh`, or empty.
    #[serde(default)]
    pub signing_format: String,
    #[serde(default)]
    pub signing_key: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub path: String,
    pub old_path: Option<String>,
    pub status: String,
    pub staged: bool,
    pub unstaged: bool,
    pub untracked: bool,
    pub conflicted: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub files: Vec<FileChange>,
}

impl Status {
    pub fn is_dirty(&self) -> bool {
        !self.files.is_empty()
    }

    pub fn has_conflicts(&self) -> bool {
        self.files.iter().any(|file| file.conflicted)
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RefChip {
    pub name: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Fork {
    pub from: u16,
    pub to: u16,
    pub color: u8,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GraphRow {
    pub lane: u16,
    pub color: u8,
    pub columns: u16,
    pub top: Vec<Option<u8>>,
    pub bottom: Vec<Option<u8>>,
    pub forks: Vec<Fork>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CommitRow {
    pub hash: String,
    pub short: String,
    pub parents: Vec<String>,
    pub author: String,
    pub email: String,
    pub at: String,
    pub subject: String,
    pub refs: Vec<RefChip>,
    pub graph: GraphRow,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Branch {
    pub name: String,
    pub hash: String,
    pub short: String,
    pub upstream: Option<String>,
    pub current: bool,
    pub at: String,
    /// Remote-tracking ref (`refs/remotes/...`), not a local branch.
    #[serde(default)]
    pub is_remote: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RepoStats {
    pub commits: u64,
    pub merges: u64,
    pub contributors: u64,
    pub branches: u64,
    pub remote_branches: u64,
    pub tags: u64,
    pub first_commit_at: Option<String>,
    pub last_commit_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HeatmapDay {
    pub date: String,
    pub count: u32,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CommitHeatmap {
    pub days: Vec<HeatmapDay>,
    pub max: u32,
    pub from: String,
    pub to: String,
    pub years: u32,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DayCommit {
    pub hash: String,
    pub short: String,
    pub subject: String,
    pub author: String,
    pub at: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TagInfo {
    pub name: String,
    pub hash: String,
    pub short: String,
    pub at: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Remote {
    pub name: String,
    pub fetch_url: String,
    pub push_url: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Stash {
    pub index: u32,
    pub name: String,
    pub message: String,
    pub hash: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReflogEntry {
    pub selector: String,
    pub message: String,
    pub hash: String,
    pub at: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub kind: String,
    pub text: String,
    pub old_no: Option<u32>,
    pub new_no: Option<u32>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiffHunk {
    pub header: String,
    pub old_start: u32,
    pub old_lines: u32,
    pub new_start: u32,
    pub new_lines: u32,
    pub lines: Vec<DiffLine>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiffFile {
    pub path: String,
    pub old_path: Option<String>,
    pub binary: bool,
    pub additions: u32,
    pub deletions: u32,
    pub hunks: Vec<DiffHunk>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Diff {
    pub files: Vec<DiffFile>,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CommitFile {
    pub path: String,
    pub old_path: Option<String>,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileList {
    pub total: usize,
    pub shown: Vec<String>,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub summary: Summary,
    pub status: Status,
    /// First history page; more via `logPage` with the fields below.
    pub commits: Vec<CommitRow>,
    /// Start commits the pages walk from (pinned so pages stay consistent).
    pub log_tips: Vec<String>,
    /// Changes when any ref moves; the UI keeps loaded pages while it is equal.
    pub log_refs_key: String,
    /// Lane state after `commits`, for the next page.
    pub log_state: crate::graph::GraphState,
    /// True when the first page was full, so there may be more.
    pub log_more: bool,
    pub branches: Vec<Branch>,
    pub tags: Vec<TagInfo>,
    pub remotes: Vec<Remote>,
    pub stashes: Vec<Stash>,
}

/// Cheap fingerprint of HEAD, the index, and dirtiness. Used to auto-refresh
/// without running a full workspace snapshot on every poll.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WatchStamp {
    pub token: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TreeEntry {
    pub name: String,
    pub path: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TextFile {
    pub path: String,
    pub text: String,
    pub binary: bool,
    pub truncated: bool,
    pub size: u64,
    pub writable: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ConflictSides {
    pub path: String,
    pub base: Option<String>,
    pub ours: Option<String>,
    pub theirs: Option<String>,
    pub working: String,
    pub binary: bool,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Identity {
    pub name: String,
    pub email: String,
    pub local_name: bool,
    pub local_email: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ImageBlob {
    pub label: String,
    pub mime: String,
    pub base64: String,
    pub size: u64,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ImageDiff {
    pub path: String,
    pub mime: String,
    pub before: Option<ImageBlob>,
    pub after: Option<ImageBlob>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LfsFile {
    pub path: String,
    pub oid: String,
    pub size: Option<u64>,
    pub checked_out: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LfsPattern {
    pub pattern: String,
    pub source: String,
    pub tracked: bool,
    pub lockable: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LfsLock {
    pub id: String,
    pub path: String,
    pub owner: String,
    pub locked_at: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LfsStatus {
    pub installed: bool,
    pub version: Option<String>,
    pub files: Vec<LfsFile>,
    #[serde(default)]
    pub patterns: Vec<LfsPattern>,
    #[serde(default)]
    pub locks: Vec<LfsLock>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SubmoduleInfo {
    pub path: String,
    pub hash: String,
    pub short: String,
    pub status: String,
    pub describe: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SubmoduleStatus {
    pub modules: Vec<SubmoduleInfo>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ShellResult {
    pub code: i32,
    pub stdout: String,
    pub stderr: String,
    pub truncated: bool,
    pub cwd: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RebaseCommit {
    pub hash: String,
    pub short: String,
    pub subject: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RebaseStep {
    pub hash: String,
    pub action: String,
    pub subject: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RebaseState {
    pub in_progress: bool,
    pub head_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BisectState {
    pub in_progress: bool,
    pub current: Option<String>,
    pub current_short: Option<String>,
    pub subject: Option<String>,
    pub steps_left: Option<u32>,
    pub first_bad: Option<String>,
    pub log: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeInfo {
    pub path: String,
    pub head: String,
    pub short: String,
    pub branch: Option<String>,
    pub bare: bool,
    pub locked: bool,
    pub prunable: bool,
    pub current: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BlameLine {
    pub line: u32,
    pub text: String,
    pub hash: String,
    pub short: String,
    pub author: String,
    pub at: String,
    pub subject: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Blame {
    pub path: String,
    pub rev: Option<String>,
    pub lines: Vec<BlameLine>,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GitEngineStatus {
    /// Active engine: `system`, `libgit`, or `none`.
    pub backend: String,
    /// User preference: `system` (default) or `libgit`.
    pub preferred: String,
    pub system_git_available: bool,
    pub system_git_version: Option<String>,
    pub libgit_available: bool,
    /// True when Git is missing and the user has not chosen libgit yet.
    pub needs_choice: bool,
    pub install_url: String,
    pub detail: String,
}

/// Stored in assist.json. `default` per field: a file from an older Trellis
/// (missing newer fields) keeps the fields it has (docs/stability.md).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AssistSettings {
    pub provider: String,
    pub base_url: String,
    pub model: String,
    pub api_key_env: String,
}

impl Default for AssistSettings {
    fn default() -> Self {
        Self {
            provider: "heuristic".into(),
            base_url: "https://api.openai.com/v1".into(),
            model: "gpt-4o-mini".into(),
            api_key_env: "TRELLIS_AI_KEY".into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProviderInfo {
    pub id: String,
    pub name: String,
    pub available: bool,
    pub network: bool,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AssistResponse {
    pub provider: String,
    pub text: String,
    pub used_network: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecentRepo {
    pub path: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub opened_at: i64,
}

#[cfg(test)]
mod settings_tests {
    use super::*;

    #[test]
    fn older_settings_files_keep_the_fields_they_have() {
        // A file written before `apiKeyEnv` existed must not lose the rest.
        let old = r#"{"provider":"openai","baseUrl":"http://localhost:8080/v1","model":"local"}"#;
        let settings: AssistSettings = serde_json::from_str(old).unwrap();
        assert_eq!(settings.provider, "openai");
        assert_eq!(settings.base_url, "http://localhost:8080/v1");
        assert_eq!(settings.model, "local");
        assert_eq!(settings.api_key_env, AssistSettings::default().api_key_env);
    }

    #[test]
    fn unknown_fields_from_a_newer_trellis_are_ignored() {
        let newer = r#"{"provider":"openai","futureOption":true}"#;
        let settings: AssistSettings = serde_json::from_str(newer).unwrap();
        assert_eq!(settings.provider, "openai");
    }

    #[test]
    fn recent_entries_need_only_a_path() {
        let entries: Vec<RecentRepo> = serde_json::from_str(r#"[{"path":"/x"}]"#).unwrap();
        assert_eq!(entries[0].path, "/x");
        assert_eq!(entries[0].opened_at, 0);
    }
}

/// One page of history (see `read::log_page`).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogPage {
    pub commits: Vec<CommitRow>,
    pub tips: Vec<String>,
    pub refs_key: String,
    pub state: crate::graph::GraphState,
    pub more: bool,
}
