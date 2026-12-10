//! Sparse-checkout helpers (system Git).

use crate::error::{Error, Result};
use crate::gitcmd::Git;

#[derive(Debug, Clone, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SparseStatus {
    pub enabled: bool,
    pub cone: bool,
    pub patterns: Vec<String>,
}

pub fn status(repo: &str) -> Result<SparseStatus> {
    let git = Git::open(repo)?;
    let sparse = git.path().join(".git").join("info").join("sparse-checkout");
    let enabled = git
        .run_allow(&["config", "--get", "core.sparseCheckout"], &[0, 1], 8_000)?
        .stdout
        .trim()
        == "true";
    let cone = git
        .run_allow(
            &["config", "--get", "core.sparseCheckoutCone"],
            &[0, 1],
            8_000,
        )?
        .stdout
        .trim()
        != "false";
    let patterns = if sparse.exists() {
        std::fs::read_to_string(&sparse)?
            .lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty() && !l.starts_with('#'))
            .collect()
    } else {
        Vec::new()
    };
    Ok(SparseStatus {
        enabled,
        cone,
        patterns,
    })
}

pub fn init(repo: &str, cone: bool) -> Result<SparseStatus> {
    let git = Git::open(repo)?;
    if cone {
        git.run(&["sparse-checkout", "init", "--cone"])?;
    } else {
        git.run(&["sparse-checkout", "init", "--no-cone"])?;
    }
    status(repo)
}

pub fn set_patterns(repo: &str, patterns: &[String]) -> Result<SparseStatus> {
    let git = Git::open(repo)?;
    if patterns.is_empty() {
        return Err(Error::msg("add at least one sparse-checkout pattern"));
    }
    let mut args = vec!["sparse-checkout", "set"];
    let owned: Vec<&str> = patterns.iter().map(String::as_str).collect();
    args.extend(owned);
    git.run(&args)?;
    status(repo)
}

pub fn disable(repo: &str) -> Result<SparseStatus> {
    let git = Git::open(repo)?;
    let _ = git.run_allow(&["sparse-checkout", "disable"], &[0, 1], 64_000)?;
    status(repo)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TestRepo;

    #[test]
    fn enables_cone_sparse_checkout() {
        let repo = TestRepo::new();
        std::fs::create_dir_all(repo.path.join("src")).unwrap();
        std::fs::write(repo.path.join("src/a.txt"), "a\n").unwrap();
        std::fs::write(repo.path.join("README.md"), "r\n").unwrap();
        repo.commit_all("seed");
        let st = init(&repo.root(), true).unwrap();
        assert!(st.enabled);
        let st = set_patterns(&repo.root(), &["src".into()]).unwrap();
        assert!(st.patterns.iter().any(|p| p.contains("src")));
        let st = disable(&repo.root()).unwrap();
        assert!(!st.enabled, "disable must turn sparse-checkout off: {st:?}");
        assert!(repo.path.join("README.md").exists());
    }
}
