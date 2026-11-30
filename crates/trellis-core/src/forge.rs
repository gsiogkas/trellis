//! Lightweight GitHub PR surface via the `gh` CLI when installed.

use std::process::{Command, Stdio};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::{Error, Result};
use crate::gitcmd::Git;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ForgeStatus {
    pub gh_available: bool,
    pub gh_version: Option<String>,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PullRequest {
    pub number: u64,
    pub title: String,
    pub url: String,
    pub state: String,
    pub is_draft: bool,
    pub head_ref_name: String,
    pub base_ref_name: String,
    pub author: String,
}

pub fn status() -> ForgeStatus {
    match run_gh(&["--version"], None) {
        Ok(text) => {
            let line = text.lines().next().unwrap_or("gh").trim().to_string();
            ForgeStatus {
                gh_available: true,
                gh_version: Some(line.clone()),
                detail: format!("GitHub CLI ready ({line})"),
            }
        }
        Err(_) => ForgeStatus {
            gh_available: false,
            gh_version: None,
            detail: "Install GitHub CLI (`gh`) to list and create pull requests.".into(),
        },
    }
}

pub fn list_prs(repo: &str, limit: u64) -> Result<Vec<PullRequest>> {
    let _ = Git::open(repo)?;
    let limit = limit.clamp(1, 50);
    let raw = run_gh(
        &[
            "pr",
            "list",
            "--limit",
            &limit.to_string(),
            "--json",
            "number,title,url,state,isDraft,headRefName,baseRefName,author",
        ],
        Some(repo),
    )?;
    let values: Vec<Value> = serde_json::from_str(&raw).map_err(|e| Error::msg(e.to_string()))?;
    Ok(values
        .into_iter()
        .filter_map(|v| {
            Some(PullRequest {
                number: v.get("number")?.as_u64()?,
                title: v.get("title")?.as_str()?.to_string(),
                url: v.get("url")?.as_str()?.to_string(),
                state: v.get("state")?.as_str()?.to_string(),
                is_draft: v.get("isDraft").and_then(|x| x.as_bool()).unwrap_or(false),
                head_ref_name: v.get("headRefName")?.as_str()?.to_string(),
                base_ref_name: v.get("baseRefName")?.as_str()?.to_string(),
                author: v
                    .get("author")
                    .and_then(|a| a.get("login"))
                    .and_then(|l| l.as_str())
                    .unwrap_or("")
                    .to_string(),
            })
        })
        .collect())
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PrCheck {
    pub name: String,
    pub state: String,
    pub bucket: String,
    pub link: String,
}

pub fn pr_checks(repo: &str, number: u64) -> Result<Vec<PrCheck>> {
    let _ = Git::open(repo)?;
    let raw = run_gh(
        &[
            "pr",
            "checks",
            &number.to_string(),
            "--json",
            "name,state,bucket,link",
        ],
        Some(repo),
    )?;
    let values: Vec<Value> = serde_json::from_str(&raw).unwrap_or_default();
    Ok(values
        .into_iter()
        .filter_map(|v| {
            Some(PrCheck {
                name: v.get("name")?.as_str()?.to_string(),
                state: v.get("state")?.as_str().unwrap_or("").to_string(),
                bucket: v.get("bucket")?.as_str().unwrap_or("").to_string(),
                link: v.get("link")?.as_str().unwrap_or("").to_string(),
            })
        })
        .collect())
}

pub fn create_pr(
    repo: &str,
    title: &str,
    body: &str,
    base: &str,
    draft: bool,
) -> Result<PullRequest> {
    let _ = Git::open(repo)?;
    let title = title.trim();
    if title.is_empty() {
        return Err(Error::msg("PR title is required"));
    }
    let mut args = vec![
        "pr",
        "create",
        "--title",
        title,
        "--body",
        body,
        "--json",
        "number,title,url,state,isDraft,headRefName,baseRefName,author",
    ];
    if !base.trim().is_empty() {
        args.push("--base");
        args.push(base.trim());
    }
    if draft {
        args.push("--draft");
    }
    let raw = run_gh(&args, Some(repo))?;
    let v: Value = serde_json::from_str(&raw).map_err(|e| Error::msg(e.to_string()))?;
    Ok(PullRequest {
        number: v
            .get("number")
            .and_then(|n| n.as_u64())
            .ok_or_else(|| Error::msg("gh did not return a PR number"))?,
        title: v
            .get("title")
            .and_then(|t| t.as_str())
            .unwrap_or(title)
            .to_string(),
        url: v
            .get("url")
            .and_then(|u| u.as_str())
            .unwrap_or("")
            .to_string(),
        state: v
            .get("state")
            .and_then(|s| s.as_str())
            .unwrap_or("OPEN")
            .to_string(),
        is_draft: v.get("isDraft").and_then(|x| x.as_bool()).unwrap_or(draft),
        head_ref_name: v
            .get("headRefName")
            .and_then(|s| s.as_str())
            .unwrap_or("")
            .to_string(),
        base_ref_name: v
            .get("baseRefName")
            .and_then(|s| s.as_str())
            .unwrap_or(base)
            .to_string(),
        author: v
            .get("author")
            .and_then(|a| a.get("login"))
            .and_then(|l| l.as_str())
            .unwrap_or("")
            .to_string(),
    })
}

fn run_gh(args: &[&str], cwd: Option<&str>) -> Result<String> {
    let mut cmd = Command::new("gh");
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(cwd) = cwd {
        cmd.current_dir(cwd);
    }
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            return Err(Error::msg(
                "GitHub CLI (`gh`) is not installed or not on PATH",
            ));
        }
        Err(err) => return Err(err.into()),
    };
    let started = std::time::Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if started.elapsed() > Duration::from_secs(60) => {
                let _ = child.kill();
                return Err(Error::msg("gh timed out"));
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(20)),
            Err(err) => return Err(err.into()),
        }
    }
    let output = child.wait_with_output().map_err(Error::from)?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(Error::msg(if err.trim().is_empty() {
            format!("gh exited {}", output.status.code().unwrap_or(-1))
        } else {
            err.trim().to_string()
        }));
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_does_not_panic() {
        let _ = status();
    }
}
