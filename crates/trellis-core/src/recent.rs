use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::error::Result;
use crate::model::RecentRepo;

const MAX_RECENT: usize = 12;

pub fn recent_repos() -> Result<Vec<RecentRepo>> {
    Ok(read_recent(&config_file()))
}

pub fn remember(path: &str) -> Result<Vec<RecentRepo>> {
    let path = path.trim();
    if path.is_empty() {
        return recent_repos();
    }
    let name = Path::new(path)
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string());
    let mut items = read_recent(&config_file());
    items.retain(|item| item.path != path);
    items.insert(
        0,
        RecentRepo {
            path: path.to_string(),
            name,
            opened_at: now_ms(),
        },
    );
    items.truncate(MAX_RECENT);
    write_recent(&config_file(), &items)?;
    Ok(items)
}

pub(crate) fn read_recent(path: &Path) -> Vec<RecentRepo> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str(&text).unwrap_or_default()
}

pub(crate) fn write_recent(path: &Path, items: &[RecentRepo]) -> Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(path, serde_json::to_string_pretty(items)?)?;
    Ok(())
}

fn config_file() -> std::path::PathBuf {
    crate::assist::config_dir().join("recent.json")
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;

    #[test]
    fn remembers_the_latest_repo_first() {
        let dir = TestRepo::new();
        let file = dir.path.join("recent.json");
        write_recent(&file, &[]).unwrap();
        let mut items = read_recent(&file);
        items.insert(
            0,
            RecentRepo {
                path: "/tmp/one".into(),
                name: "one".into(),
                opened_at: 1,
            },
        );
        items.insert(
            0,
            RecentRepo {
                path: "/tmp/two".into(),
                name: "two".into(),
                opened_at: 2,
            },
        );
        write_recent(&file, &items).unwrap();
        let loaded = read_recent(&file);
        assert_eq!(loaded[0].name, "two");
    }
}
