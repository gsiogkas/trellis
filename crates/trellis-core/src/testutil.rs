use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};

static NEXT: AtomicU64 = AtomicU64::new(0);

pub struct TestRepo {
    pub path: PathBuf,
}

impl TestRepo {
    pub fn new() -> Self {
        let path = std::env::temp_dir().join(format!(
            "trellis-test-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&path);
        std::fs::create_dir_all(&path).unwrap();
        let repo = Self { path };
        repo.git(&["init", "-b", "main"]);
        repo.git(&["config", "user.email", "test@trellis.local"]);
        repo.git(&["config", "user.name", "Trellis Test"]);
        // Keep LF in the worktree so assertions match Unix CI (Windows defaults to autocrlf=true).
        repo.git(&["config", "core.autocrlf", "false"]);
        repo
    }

    pub fn git(&self, args: &[&str]) {
        let status = Command::new("git")
            .arg("-C")
            .arg(&self.path)
            .args(args)
            .env("GIT_AUTHOR_NAME", "Trellis Test")
            .env("GIT_AUTHOR_EMAIL", "test@trellis.local")
            .env("GIT_COMMITTER_NAME", "Trellis Test")
            .env("GIT_COMMITTER_EMAIL", "test@trellis.local")
            .status()
            .expect("git");
        assert!(
            status.success(),
            "git {args:?} failed in {}",
            self.path.display()
        );
    }

    pub fn commit_all(&self, message: &str) {
        self.git(&["add", "-A"]);
        self.git(&["commit", "-m", message]);
    }

    pub fn root(&self) -> String {
        self.path.display().to_string()
    }
}

impl Drop for TestRepo {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.path);
    }
}
