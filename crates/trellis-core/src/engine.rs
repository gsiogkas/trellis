//! Git engine selection: system `git` (default) or in-process libgit2.
//!
//! Libgit is optional and non-default. When system Git is missing, the UI
//! offers Install Git vs Use libgit.
//!
//! System Git availability / version are probed once per process and cached so
//! hot paths (`Git::open`, every `git` spawn check) do not pay for two
//! `git --version` processes each call.

use std::sync::RwLock;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::assist::config_dir;
use crate::error::{Error, Result};
use crate::model::GitEngineStatus;

const PREFERRED_SYSTEM: &str = "system";
const PREFERRED_LIBGIT: &str = "libgit";

/// Stored in engine.json; missing fields take their defaults (docs/stability.md).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct EngineSettings {
    /// `system` (default) or `libgit`
    pub backend: String,
}

impl Default for EngineSettings {
    fn default() -> Self {
        Self {
            backend: PREFERRED_SYSTEM.into(),
        }
    }
}

#[derive(Debug, Clone)]
struct SystemGitProbe {
    available: bool,
    version: Option<String>,
    probed_at: Instant,
}

/// How long a "Git missing" probe stays trusted before we look again.
const MISSING_GIT_REPROBE: Duration = Duration::from_secs(5);

static OVERRIDE: RwLock<Option<String>> = RwLock::new(None);
static SYSTEM_PROBE: RwLock<Option<SystemGitProbe>> = RwLock::new(None);

pub fn read_settings() -> EngineSettings {
    let path = config_dir().join("engine.json");
    let Ok(text) = std::fs::read_to_string(path) else {
        return EngineSettings::default();
    };
    serde_json::from_str(&text).unwrap_or_default()
}

pub fn write_settings(settings: &EngineSettings) -> Result<EngineSettings> {
    let mut settings = settings.clone();
    if settings.backend != PREFERRED_LIBGIT {
        settings.backend = PREFERRED_SYSTEM.into();
    }
    let dir = config_dir();
    std::fs::create_dir_all(&dir)?;
    std::fs::write(
        dir.join("engine.json"),
        serde_json::to_string_pretty(&settings)?,
    )?;
    if let Ok(mut guard) = OVERRIDE.write() {
        *guard = Some(settings.backend.clone());
    }
    invalidate_system_git_cache();
    Ok(settings)
}

pub fn choose(backend: &str) -> Result<GitEngineStatus> {
    let backend = backend.trim();
    if backend != PREFERRED_SYSTEM && backend != PREFERRED_LIBGIT {
        return Err(Error::msg("backend must be system or libgit"));
    }
    invalidate_system_git_cache();
    if backend == PREFERRED_SYSTEM && !system_git_available() {
        return Err(Error::msg(
            "System Git is not on PATH. Install Git, or choose libgit.",
        ));
    }
    write_settings(&EngineSettings {
        backend: backend.into(),
    })?;
    Ok(status())
}

pub fn status() -> GitEngineStatus {
    let preferred = active_preferred();
    let probe = system_git_probe();
    let system_ok = probe.available;
    let version = probe.version;
    let needs_choice = !system_ok && preferred != PREFERRED_LIBGIT;
    let active = if preferred == PREFERRED_LIBGIT {
        PREFERRED_LIBGIT
    } else if system_ok {
        PREFERRED_SYSTEM
    } else {
        "none"
    };
    GitEngineStatus {
        backend: active.into(),
        preferred: preferred.clone(),
        system_git_available: system_ok,
        system_git_version: version.clone(),
        libgit_available: true,
        needs_choice,
        install_url: git_install_url(),
        detail: if needs_choice {
            "Git is not installed. Install Git (recommended) or use the built-in libgit engine."
                .into()
        } else if active == PREFERRED_LIBGIT {
            "Using in-process libgit2. Hooks, LFS, interactive rebase, and some network flows need system Git."
                .into()
        } else {
            format!(
                "Using system Git{}",
                version
                    .as_ref()
                    .map(|v| format!(" ({v})"))
                    .unwrap_or_default()
            )
        },
    }
}

/// True when repository ops should go through libgit2 instead of `git`.
///
/// Reads only the preferred backend setting — does not spawn `git --version`.
pub fn uses_libgit() -> bool {
    active_preferred() == PREFERRED_LIBGIT
}

fn active_preferred() -> String {
    if let Ok(guard) = OVERRIDE.read()
        && let Some(value) = guard.as_ref()
    {
        return value.clone();
    }
    let settings = read_settings();
    if let Ok(mut guard) = OVERRIDE.write() {
        *guard = Some(settings.backend.clone());
    }
    settings.backend
}

pub fn invalidate_system_git_cache() {
    if let Ok(mut guard) = SYSTEM_PROBE.write() {
        *guard = None;
    }
}

fn system_git_probe() -> SystemGitProbe {
    if let Ok(guard) = SYSTEM_PROBE.read()
        && let Some(cached) = guard.as_ref()
    {
        // Trust a positive cache always. If Git looked missing, keep that
        // result briefly so hot paths do not spawn, then re-check so an
        // install mid-session is noticed without restarting Trellis.
        if cached.available
            || active_preferred() == PREFERRED_LIBGIT
            || cached.probed_at.elapsed() < MISSING_GIT_REPROBE
        {
            return cached.clone();
        }
    }
    let probed = probe_system_git_uncached();
    if let Ok(mut guard) = SYSTEM_PROBE.write() {
        *guard = Some(probed.clone());
    }
    probed
}

fn probe_system_git_uncached() -> SystemGitProbe {
    let available = crate::gitcmd::command("git")
        .arg("--version")
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    let version = if available {
        read_system_git_version()
    } else {
        None
    };
    SystemGitProbe {
        available,
        version,
        probed_at: Instant::now(),
    }
}

pub fn system_git_available() -> bool {
    system_git_probe().available
}

fn read_system_git_version() -> Option<String> {
    let out = crate::gitcmd::command("git")
        .arg("--version")
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let line = text.lines().next()?.trim();
    if line.is_empty() {
        None
    } else {
        Some(line.to_string())
    }
}

pub fn git_install_url() -> String {
    if cfg!(target_os = "windows") {
        "https://git-scm.com/download/win".into()
    } else if cfg!(target_os = "macos") {
        "https://git-scm.com/download/mac".into()
    } else {
        "https://git-scm.com/download/linux".into()
    }
}

pub fn require_ready() -> Result<()> {
    if uses_libgit() {
        return Ok(());
    }
    if system_git_available() {
        return Ok(());
    }
    Err(Error::msg(
        "Git is not installed. Choose Install Git or Use libgit in Trellis.",
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_prefers_system() {
        assert_eq!(EngineSettings::default().backend, "system");
    }

    #[test]
    fn install_url_is_https() {
        assert!(git_install_url().starts_with("https://"));
    }

    #[test]
    fn uses_libgit_follows_override_without_status_spawns() {
        let previous = OVERRIDE.read().ok().and_then(|g| g.clone());
        {
            let mut guard = OVERRIDE.write().unwrap();
            *guard = Some(PREFERRED_LIBGIT.into());
        }
        assert!(uses_libgit());
        {
            let mut guard = OVERRIDE.write().unwrap();
            *guard = Some(PREFERRED_SYSTEM.into());
        }
        assert!(!uses_libgit());
        {
            let mut guard = OVERRIDE.write().unwrap();
            *guard = previous;
        }
    }

    #[test]
    fn system_probe_cache_returns_stable_result() {
        invalidate_system_git_cache();
        let first = system_git_available();
        let second = system_git_available();
        assert_eq!(first, second);
        let cached = SYSTEM_PROBE.read().unwrap().clone();
        assert!(cached.is_some());
        assert_eq!(cached.unwrap().available, first);
    }
}
