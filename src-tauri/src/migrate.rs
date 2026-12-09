//! One-time carry-over of WebView storage after the app ID moved from
//! `dev.cvrlab.trellis` to `dev.gsiogkas.trellis` (0.31.0-alpha.5).
//!
//! The UI keeps theme, layout, open repo tabs and saved Git identity
//! profiles in `localStorage`, which lives in a folder named after the app
//! ID: `<local data dir>/<id>` on Linux and Windows (Tauri points WebKitGTK
//! and WebView2 there) and `~/Library/WebKit/<id>` on macOS (WKWebView's
//! store for the bundle ID). Before the window opens, a missing new folder is
//! filled with a copy of the old one. The old folder is left untouched.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

pub const OLD_ID: &str = "dev.cvrlab.trellis";
pub const APP_ID: &str = "dev.gsiogkas.trellis";

/// Best effort: a failure is reported and the app starts with fresh storage.
pub fn webview_storage() {
    for base in storage_roots() {
        let (old, new) = (base.join(OLD_ID), base.join(APP_ID));
        let staging = base.join(format!("{APP_ID}.migrating"));
        match copy_if_missing(&old, &new, &staging) {
            Ok(true) => eprintln!("Trellis: carried settings over from {}", old.display()),
            Ok(false) => {}
            Err(err) => eprintln!(
                "Trellis: could not carry settings over from {}: {err}",
                old.display()
            ),
        }
    }
}

fn storage_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if let Some(dir) = dirs::data_local_dir() {
        roots.push(dir);
    }
    #[cfg(target_os = "macos")]
    if let Some(home) = dirs::home_dir() {
        roots.push(home.join("Library").join("WebKit"));
    }
    roots
}

/// Copies `old` to `new` when `old` exists and `new` does not. The copy is
/// built in `staging` and renamed into place, so an interrupted run never
/// leaves a half-filled `new` that would block the next attempt.
fn copy_if_missing(old: &Path, new: &Path, staging: &Path) -> io::Result<bool> {
    if new.exists() || !old.is_dir() {
        return Ok(false);
    }
    if staging.exists() {
        fs::remove_dir_all(staging)?;
    }
    copy_dir(old, staging)?;
    fs::rename(staging, new)?;
    Ok(true)
}

/// Regular files and folders only: lock symlinks and sockets a running
/// WebView leaves behind are skipped.
fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        let dest = to.join(entry.file_name());
        if kind.is_dir() {
            copy_dir(&entry.path(), &dest)?;
        } else if kind.is_file() {
            fs::copy(entry.path(), &dest)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("trellis-migrate-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn app_id_matches_tauri_conf() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(conf["identifier"], APP_ID);
    }

    #[test]
    fn copies_old_storage_once() {
        let base = scratch("once");
        let (old, new, staging) = (base.join("old"), base.join("new"), base.join("staging"));
        fs::create_dir_all(old.join("localstorage")).unwrap();
        fs::write(old.join("localstorage/file.sqlite"), b"theme=forest").unwrap();
        fs::write(old.join("top.txt"), b"x").unwrap();

        assert!(copy_if_missing(&old, &new, &staging).unwrap());
        assert_eq!(
            fs::read(new.join("localstorage/file.sqlite")).unwrap(),
            b"theme=forest"
        );
        assert_eq!(fs::read(new.join("top.txt")).unwrap(), b"x");
        assert!(old.join("top.txt").exists(), "old storage stays in place");
        assert!(!staging.exists());

        // Second launch: new storage exists, nothing is overwritten.
        fs::write(new.join("top.txt"), b"changed").unwrap();
        assert!(!copy_if_missing(&old, &new, &staging).unwrap());
        assert_eq!(fs::read(new.join("top.txt")).unwrap(), b"changed");
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn nothing_to_do_without_old_storage() {
        let base = scratch("none");
        let (old, new, staging) = (base.join("old"), base.join("new"), base.join("staging"));
        assert!(!copy_if_missing(&old, &new, &staging).unwrap());
        assert!(!new.exists());
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn leftover_staging_from_an_interrupted_run_is_replaced() {
        let base = scratch("staging");
        let (old, new, staging) = (base.join("old"), base.join("new"), base.join("staging"));
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("a"), b"1").unwrap();
        fs::create_dir_all(&staging).unwrap();
        fs::write(staging.join("stale"), b"half").unwrap();

        assert!(copy_if_missing(&old, &new, &staging).unwrap());
        assert!(new.join("a").exists());
        assert!(!new.join("stale").exists());
        fs::remove_dir_all(&base).unwrap();
    }
}
