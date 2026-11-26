use std::path::Path;
use std::time::Duration;

use crate::error::{Error, Result};
use crate::model::{AssistResponse, AssistSettings, ProviderInfo, Status};
use crate::read;

pub fn providers() -> Vec<ProviderInfo> {
    let settings = read_settings();
    let key_ready = std::env::var(&settings.api_key_env)
        .ok()
        .is_some_and(|key| !key.trim().is_empty());
    vec![
        ProviderInfo {
            id: "heuristic".into(),
            name: "Local draft".into(),
            available: true,
            network: false,
            detail: "Builds a commit message from the changed paths. Nothing leaves the machine."
                .into(),
        },
        ProviderInfo {
            id: "openai".into(),
            name: "OpenAI-compatible".into(),
            available: key_ready,
            network: true,
            detail: format!(
                "Sends a truncated diff to {}/chat/completions. The key is read from {} and is never stored.",
                settings.base_url.trim_end_matches('/'),
                settings.api_key_env
            ),
        },
    ]
}

pub fn read_settings() -> AssistSettings {
    let path = config_dir().join("assist.json");
    let Ok(text) = std::fs::read_to_string(path) else {
        return AssistSettings::default();
    };
    serde_json::from_str(&text).unwrap_or_default()
}

pub fn write_settings(settings: &AssistSettings) -> Result<AssistSettings> {
    let settings = sanitize(settings);
    let dir = config_dir();
    std::fs::create_dir_all(&dir)?;
    let path = dir.join("assist.json");
    std::fs::write(path, serde_json::to_string_pretty(&settings)?)?;
    Ok(settings)
}

pub fn assist(
    repo: &str,
    kind: &str,
    staged_only: bool,
    provider_override: Option<&str>,
) -> Result<AssistResponse> {
    if kind != "commit" && kind != "explain" && kind != "insight" {
        return Err(Error::msg(
            "assist kind must be commit, explain, or insight",
        ));
    }
    let settings = read_settings();
    let provider = provider_override.unwrap_or(settings.provider.as_str());
    let text = if kind == "insight" {
        match provider {
            "heuristic" => heuristic_insight(repo)?,
            "openai" => openai_insight(&settings, repo)?,
            other => return Err(Error::msg(format!("unknown assist provider: {other}"))),
        }
    } else {
        let status = read::status(repo)?;
        let files = selected_files(&status, staged_only);
        if files.is_empty() {
            return Err(Error::msg(if staged_only {
                "nothing is staged"
            } else {
                "there are no changes to describe"
            }));
        }
        match provider {
            "heuristic" => {
                if kind == "commit" {
                    heuristic_commit(&files)
                } else {
                    heuristic_explain(&files)
                }
            }
            "openai" => openai_text(&settings, kind, repo, staged_only, &files)?,
            other => return Err(Error::msg(format!("unknown assist provider: {other}"))),
        }
    };
    Ok(AssistResponse {
        provider: provider.to_string(),
        text,
        used_network: provider == "openai",
    })
}

fn openai_text(
    settings: &AssistSettings,
    kind: &str,
    repo: &str,
    staged_only: bool,
    files: &[(String, String)],
) -> Result<String> {
    let diff = collect_diff(repo, staged_only)?;
    let system = if kind == "commit" {
        "You write git commit messages. Reply with a subject of at most 72 characters in the imperative mood, then a blank line and a short body only if it adds information. No markdown fences."
    } else {
        "Explain this git diff in one short paragraph for a developer. No markdown fences."
    };
    let user = format!(
        "Changed files:\n{}\n\nDiff:\n{}",
        files
            .iter()
            .map(|(status, path)| format!("{status} {path}"))
            .collect::<Vec<_>>()
            .join("\n"),
        truncate(&diff, 12_000)
    );
    chat(settings, system, &user)
}

fn chat(settings: &AssistSettings, system: &str, user: &str) -> Result<String> {
    let key = std::env::var(&settings.api_key_env).map_err(|_| {
        Error::msg(format!(
            "set {} to use the OpenAI-compatible provider, or switch to the local draft",
            settings.api_key_env
        ))
    })?;
    if key.trim().is_empty() {
        return Err(Error::msg(format!("{} is empty", settings.api_key_env)));
    }
    let url = format!(
        "{}/chat/completions",
        settings.base_url.trim_end_matches('/')
    );
    let body = serde_json::json!({
        "model": settings.model,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user}
        ]
    });
    let response = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(45))
        .build()?
        .post(url)
        .bearer_auth(key.trim())
        .json(&body)
        .send()?;
    let status = response.status();
    let text = response.text()?;
    if !status.is_success() {
        return Err(Error::msg(format!(
            "assist provider returned {status}: {}",
            truncate(&text, 400)
        )));
    }
    let parsed: serde_json::Value = serde_json::from_str(&text)?;
    let content = parsed["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string();
    if content.is_empty() {
        return Err(Error::msg("assist provider returned an empty message"));
    }
    Ok(content)
}

fn collect_diff(repo: &str, staged_only: bool) -> Result<String> {
    let git_diff = if staged_only {
        read::diff(repo, None, None, true)?
    } else {
        read::diff(repo, None, None, false)?
    };
    let mut text = String::new();
    for file in git_diff.files {
        text.push_str(&format!("\n# {}\n", file.path));
        for hunk in file.hunks.iter().take(8) {
            text.push_str(&hunk.header);
            text.push('\n');
            for line in hunk.lines.iter().take(40) {
                let prefix = match line.kind.as_str() {
                    "add" => "+",
                    "del" => "-",
                    _ => " ",
                };
                text.push_str(prefix);
                text.push_str(&line.text);
                text.push('\n');
            }
        }
        if text.len() > 12_000 {
            break;
        }
    }
    Ok(text)
}

fn selected_files(status: &Status, staged_only: bool) -> Vec<(String, String)> {
    let mut files = Vec::new();
    for file in &status.files {
        if staged_only && !file.staged {
            continue;
        }
        if files.iter().any(|(_, path)| path == &file.path) {
            continue;
        }
        files.push((file.status.clone(), file.path.clone()));
    }
    files
}

fn heuristic_commit(files: &[(String, String)]) -> String {
    if files.len() == 1 {
        let (status, path) = &files[0];
        return format!("{} {path}", verb(status));
    }
    let dirs: Vec<&str> = files
        .iter()
        .map(|(_, path)| path.split('/').next().unwrap_or(path.as_str()))
        .collect();
    let mut unique = dirs.clone();
    unique.sort_unstable();
    unique.dedup();
    let subject = if unique.len() == 1 {
        format!("Update {}", unique[0])
    } else {
        format!("Update {} files", files.len())
    };
    let mut body = String::new();
    for (status, path) in files.iter().take(12) {
        body.push_str(&format!("\n{status} {path}"));
    }
    if files.len() > 12 {
        body.push_str(&format!("\n… and {} more", files.len() - 12));
    }
    format!("{subject}\n{body}")
}

fn heuristic_insight(repo: &str) -> Result<String> {
    let summary = read::summary(repo)?;
    let status = read::status(repo)?;
    let commits = read::log_commits(repo, 8, true, "")?;
    let branches = read::branches(repo)?;
    let mut out = String::new();
    let branch = summary.branch.clone().unwrap_or_else(|| {
        if summary.detached {
            format!(
                "detached at {}",
                summary.head_short.unwrap_or_else(|| "?".into())
            )
        } else {
            "(no branch)".into()
        }
    });
    out.push_str(&format!("Repository: {}\n", summary.name));
    out.push_str(&format!("Branch: {branch}\n"));
    if let Some(upstream) = &summary.upstream {
        out.push_str(&format!(
            "Upstream: {upstream} (ahead {}, behind {})\n",
            summary.ahead, summary.behind
        ));
    } else {
        out.push_str("Upstream: none\n");
    }
    out.push_str(&format!(
        "Working tree: {} changed path{}\n",
        status.files.len(),
        if status.files.len() == 1 { "" } else { "s" }
    ));
    if summary.conflicted {
        out.push_str("Conflicts are present.\n");
    }
    let local = branches.iter().filter(|b| !b.name.contains('/')).count();
    out.push_str(&format!("Local branches: {local}\n"));
    out.push_str("\nRecent commits:\n");
    for commit in commits.iter().take(8) {
        out.push_str(&format!("- {} {}\n", commit.short, commit.subject));
    }
    if !status.files.is_empty() {
        out.push_str("\nTop changes:\n");
        for file in status.files.iter().take(10) {
            out.push_str(&format!("- {} {}\n", file.status, file.path));
        }
        if status.files.len() > 10 {
            out.push_str(&format!("… and {} more\n", status.files.len() - 10));
        }
    }
    Ok(out)
}

fn openai_insight(settings: &AssistSettings, repo: &str) -> Result<String> {
    let briefing = heuristic_insight(repo)?;
    chat(
        settings,
        "You brief a developer on the state of a git repository. Reply with a short paragraph plus at most five bullets. No markdown fences.",
        &format!("Repository briefing:\n{briefing}"),
    )
}

fn heuristic_explain(files: &[(String, String)]) -> String {
    let added = files
        .iter()
        .filter(|(status, _)| status == "?" || status == "A")
        .count();
    let removed = files.iter().filter(|(status, _)| status == "D").count();
    let modified = files.len().saturating_sub(added + removed);
    let mut dirs: Vec<&str> = files
        .iter()
        .map(|(_, path)| path.split('/').next().unwrap_or(path.as_str()))
        .collect();
    dirs.sort_unstable();
    dirs.dedup();
    let where_text = if dirs.len() <= 4 {
        dirs.join(", ")
    } else {
        format!("{} and {} more areas", dirs[..3].join(", "), dirs.len() - 3)
    };
    format!(
        "This change touches {} file{}. {added} added, {modified} modified, {removed} removed. Areas: {where_text}.",
        files.len(),
        if files.len() == 1 { "" } else { "s" }
    )
}

fn verb(status: &str) -> &'static str {
    match status {
        "A" | "?" => "Add",
        "D" => "Remove",
        "R" => "Rename",
        _ => "Update",
    }
}

fn sanitize(settings: &AssistSettings) -> AssistSettings {
    let mut settings = settings.clone();
    if settings.provider != "openai" {
        settings.provider = "heuristic".into();
    }
    if settings.base_url.trim().is_empty() {
        settings.base_url = AssistSettings::default().base_url;
    }
    settings.base_url = settings.base_url.trim().trim_end_matches('/').to_string();
    if !(settings.base_url.starts_with("https://") || settings.base_url.starts_with("http://")) {
        settings.base_url = AssistSettings::default().base_url;
    }
    if settings.model.trim().is_empty() {
        settings.model = AssistSettings::default().model;
    }
    if settings.api_key_env.trim().is_empty() || settings.api_key_env.contains([' ', '=']) {
        settings.api_key_env = AssistSettings::default().api_key_env;
    }
    settings
}

fn truncate(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_string();
    }
    let mut cut = text.chars().take(max_chars).collect::<String>();
    cut.push_str("\n…");
    cut
}

pub(crate) fn config_dir() -> std::path::PathBuf {
    if let Some(dir) = std::env::var_os("TRELLIS_CONFIG_DIR") {
        return Path::new(&dir).to_path_buf();
    }
    dirs::config_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("trellis")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_draft_names_a_single_file() {
        let text = heuristic_commit(&[("M".into(), "src/app.ts".into())]);
        assert_eq!(text, "Update src/app.ts");
    }

    #[test]
    fn explain_counts_changes() {
        let text = heuristic_explain(&[
            ("M".into(), "src/a.ts".into()),
            ("A".into(), "docs/readme.md".into()),
        ]);
        assert!(text.contains("2 files"));
        assert!(text.contains("1 added"));
    }

    #[test]
    fn insight_mentions_branch_and_commits() {
        let repo = crate::testutil::TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "one\n").unwrap();
        repo.commit_all("seed insight");
        let text = heuristic_insight(&repo.root()).unwrap();
        assert!(text.contains("Branch: main"));
        assert!(text.contains("seed insight"));
        assert!(text.contains("Working tree: 0"));
    }
}
