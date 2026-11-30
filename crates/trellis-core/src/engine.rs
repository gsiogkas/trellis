//! Git engine selection: system `git` (default) or in-process libgit2.
//!
//! Libgit is optional and non-default. When system Git is missing, the UI
//! offers Install Git vs Use libgit.

use std::process::Command;
use std::sync::RwLock;

use serde::{Deserialize, Serialize};

use crate::assist::config_dir;
use crate::error::{Error, Result};
use crate::model::GitEngineStatus;

const PREFERRED_SYSTEM: &str = "system";
const PREFERRED_LIBGIT: &str = "libgit";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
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

static OVERRIDE: RwLock<Option<String>> = RwLock::new(None);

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
    Ok(settings)
}

pub fn choose(backend: &str) -> Result<GitEngineStatus> {
    let backend = backend.trim();
    if backend != PREFERRED_SYSTEM && backend != PREFERRED_LIBGIT {
        return Err(Error::msg("backend must be system or libgit"));
    }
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
    let system_ok = system_git_available();
    let version = system_git_version();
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
pub fn uses_libgit() -> bool {
    status().backend == PREFERRED_LIBGIT
}

fn active_preferred() -> String {
    if let Ok(guard) = OVERRIDE.read() {
        if let Some(value) = guard.as_ref() {
            return value.clone();
        }
    }
    let settings = read_settings();
    if let Ok(mut guard) = OVERRIDE.write() {
        *guard = Some(settings.backend.clone());
    }
    settings.backend
}

pub fn system_git_available() -> bool {
    Command::new("git")
        .arg("--version")
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn system_git_version() -> Option<String> {
    let out = Command::new("git").arg("--version").output().ok()?;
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
    let st = status();
    if st.needs_choice || st.backend == "none" {
        return Err(Error::msg(
            "Git is not installed. Choose Install Git or Use libgit in Trellis.",
        ));
    }
    Ok(())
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
}
