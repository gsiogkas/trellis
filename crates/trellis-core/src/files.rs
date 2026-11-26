use std::fs;
use std::path::Path;

use crate::error::{Error, Result};
use crate::gitcmd::{Git, check_rel_path};
use crate::model::TextFile;

const MAX_READ: u64 = 512_000;
const MAX_WRITE: usize = 512_000;

pub fn read_text_file(repo: &str, path: &str) -> Result<TextFile> {
    check_rel_path(path)?;
    let git = Git::open(repo)?;
    let full = git.path().join(path);
    ensure_inside(git.path(), &full)?;
    let meta = fs::metadata(&full).map_err(|_| Error::msg(format!("file not found: {path}")))?;
    if !meta.is_file() {
        return Err(Error::msg(format!("not a regular file: {path}")));
    }
    let size = meta.len();
    if size > MAX_READ * 4 {
        return Ok(TextFile {
            path: path.to_string(),
            text: String::new(),
            binary: true,
            truncated: false,
            size,
            writable: true,
        });
    }
    let bytes = fs::read(&full)?;
    if looks_binary(&bytes) {
        return Ok(TextFile {
            path: path.to_string(),
            text: String::new(),
            binary: true,
            truncated: false,
            size: bytes.len() as u64,
            writable: true,
        });
    }
    let truncated = bytes.len() as u64 > MAX_READ;
    let slice = if truncated {
        &bytes[..MAX_READ as usize]
    } else {
        &bytes
    };
    let text = String::from_utf8_lossy(slice).into_owned();
    Ok(TextFile {
        path: path.to_string(),
        text,
        binary: false,
        truncated,
        size: bytes.len() as u64,
        writable: !truncated,
    })
}

pub fn write_text_file(repo: &str, path: &str, text: &str) -> Result<()> {
    check_rel_path(path)?;
    if text.len() > MAX_WRITE {
        return Err(Error::msg(format!(
            "file is larger than {MAX_WRITE} bytes; edit it outside Trellis"
        )));
    }
    if text.contains('\0') {
        return Err(Error::msg("refusing to write a binary buffer"));
    }
    let git = Git::open(repo)?;
    let full = git.path().join(path);
    ensure_inside(git.path(), &full)?;
    if let Some(parent) = full.parent() {
        fs::create_dir_all(parent)?;
    }
    if full.exists() {
        let meta = fs::metadata(&full)?;
        if !meta.is_file() {
            return Err(Error::msg(format!("not a regular file: {path}")));
        }
        let existing = fs::read(&full)?;
        if looks_binary(&existing) {
            return Err(Error::msg("refusing to overwrite a binary file"));
        }
    }
    fs::write(&full, text.as_bytes())?;
    Ok(())
}

fn ensure_inside(root: &Path, candidate: &Path) -> Result<()> {
    let root = fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
    let parent = candidate
        .parent()
        .map(|path| fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf()))
        .unwrap_or_else(|| root.clone());
    if !parent.starts_with(&root) {
        return Err(Error::msg("path must stay inside the repository"));
    }
    if candidate.exists() {
        let canon = fs::canonicalize(candidate)?;
        if !canon.starts_with(&root) {
            return Err(Error::msg("path must stay inside the repository"));
        }
    }
    Ok(())
}

fn looks_binary(bytes: &[u8]) -> bool {
    bytes.contains(&0)
        || bytes
            .iter()
            .filter(|b| b.is_ascii_control() && ![b'\n', b'\r', b'\t'].contains(b))
            .count()
            > bytes.len() / 20
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;

    #[test]
    fn reads_and_writes_a_text_file() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("note.txt"), "hello\n").unwrap();
        repo.commit_all("seed");
        let root = repo.root();
        let file = read_text_file(&root, "note.txt").unwrap();
        assert_eq!(file.text, "hello\n");
        assert!(!file.binary);
        write_text_file(&root, "note.txt", "hello\nworld\n").unwrap();
        let again = read_text_file(&root, "note.txt").unwrap();
        assert_eq!(again.text, "hello\nworld\n");
    }

    #[test]
    fn rejects_parent_paths() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("a.txt"), "x\n").unwrap();
        repo.commit_all("seed");
        let err = read_text_file(&repo.root(), "../secret").unwrap_err();
        assert!(err.message.contains("inside") || err.message.contains("invalid"));
    }
}
