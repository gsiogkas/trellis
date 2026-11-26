use std::fs;
use std::path::Path;

use crate::error::{Error, Result};
use crate::gitcmd::{Git, check_rel_path};
use crate::model::{ImageBlob, ImageDiff, TextFile};

const MAX_READ: u64 = 512_000;
const MAX_WRITE: usize = 512_000;
const MAX_IMAGE: usize = 8_000_000;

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

pub fn image_diff(repo: &str, path: &str, rev: Option<&str>, staged: bool) -> Result<ImageDiff> {
    check_rel_path(path)?;
    let mime = image_mime(path).ok_or_else(|| Error::msg("not a previewable image path"))?;
    let git = Git::open(repo)?;

    let (before, after) = if let Some(rev) = rev {
        let parent = format!("{rev}^");
        (
            blob_from_git(&git, &format!("{parent}:{path}"), "Before", mime)?,
            blob_from_git(&git, &format!("{rev}:{path}"), "After", mime)?,
        )
    } else if staged {
        (
            blob_from_git(&git, &format!("HEAD:{path}"), "HEAD", mime)?,
            blob_from_git(&git, &format!(":{path}"), "Staged", mime)?,
        )
    } else {
        (
            blob_from_git(&git, &format!(":{path}"), "Index", mime)?,
            blob_from_worktree(&git, path, "Working tree", mime)?,
        )
    };

    if before.is_none() && after.is_none() {
        return Err(Error::msg(format!("no image content for {path}")));
    }

    Ok(ImageDiff {
        path: path.to_string(),
        mime: mime.to_string(),
        before,
        after,
    })
}

fn blob_from_worktree(git: &Git, path: &str, label: &str, mime: &str) -> Result<Option<ImageBlob>> {
    let full = git.path().join(path);
    ensure_inside(git.path(), &full)?;
    if !full.is_file() {
        return Ok(None);
    }
    let meta = fs::metadata(&full)?;
    let size = meta.len();
    if size as usize > MAX_IMAGE {
        return Ok(Some(ImageBlob {
            label: label.to_string(),
            mime: mime.to_string(),
            base64: String::new(),
            size,
            truncated: true,
        }));
    }
    let bytes = fs::read(&full)?;
    Ok(Some(encode_blob(label, mime, &bytes, false)))
}

fn blob_from_git(git: &Git, spec: &str, label: &str, mime: &str) -> Result<Option<ImageBlob>> {
    let out = git.run_bytes(&["show", "--textconv", spec], &[0, 128], MAX_IMAGE + 1)?;
    if out.code != 0 {
        return Ok(None);
    }
    if out.truncated || out.stdout.len() > MAX_IMAGE {
        return Ok(Some(ImageBlob {
            label: label.to_string(),
            mime: mime.to_string(),
            base64: String::new(),
            size: out.stdout.len() as u64,
            truncated: true,
        }));
    }
    if out.stdout.is_empty() {
        return Ok(None);
    }
    Ok(Some(encode_blob(label, mime, &out.stdout, false)))
}

fn encode_blob(label: &str, mime: &str, bytes: &[u8], truncated: bool) -> ImageBlob {
    ImageBlob {
        label: label.to_string(),
        mime: mime.to_string(),
        base64: base64_encode(bytes),
        size: bytes.len() as u64,
        truncated,
    }
}

fn image_mime(path: &str) -> Option<&'static str> {
    let lower = path.to_ascii_lowercase();
    if lower.ends_with(".png") {
        Some("image/png")
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        Some("image/jpeg")
    } else if lower.ends_with(".gif") {
        Some("image/gif")
    } else if lower.ends_with(".webp") {
        Some("image/webp")
    } else if lower.ends_with(".bmp") {
        Some("image/bmp")
    } else if lower.ends_with(".svg") {
        Some("image/svg+xml")
    } else if lower.ends_with(".ico") {
        Some("image/x-icon")
    } else {
        None
    }
}

fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let a = chunk[0] as u32;
        let b = chunk.get(1).copied().unwrap_or(0) as u32;
        let c = chunk.get(2).copied().unwrap_or(0) as u32;
        let n = (a << 16) | (b << 8) | c;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((n >> 6) & 63) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(n & 63) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;

    // 1×1 transparent PNG
    const TINY_PNG: &[u8] = &[
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
        0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f,
        0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00,
        0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
        0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ];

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

    #[test]
    fn image_diff_shows_working_tree_change() {
        let repo = TestRepo::new();
        std::fs::write(repo.path.join("dot.png"), TINY_PNG).unwrap();
        repo.commit_all("seed");
        const OTHER: &[u8] = &[
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
            0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90,
            0x77, 0x53, 0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8,
            0xcf, 0xc0, 0x00, 0x00, 0x00, 0x03, 0x00, 0x01, 0x00, 0x05, 0xfe, 0xd4, 0xef, 0x00, 0x00,
            0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
        ];
        std::fs::write(repo.path.join("dot.png"), OTHER).unwrap();
        let root = repo.root();
        let view = image_diff(&root, "dot.png", None, false).unwrap();
        assert_eq!(view.mime, "image/png");
        assert!(view.before.as_ref().unwrap().base64.len() > 8);
        assert!(view.after.as_ref().unwrap().base64.len() > 8);
        assert_ne!(
            view.before.as_ref().unwrap().base64,
            view.after.as_ref().unwrap().base64
        );
    }

    #[test]
    fn base64_round_trip_length() {
        let encoded = base64_encode(b"hi");
        assert_eq!(encoded, "aGk=");
    }
}
