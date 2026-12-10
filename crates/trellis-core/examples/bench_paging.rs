//! History paging on large repositories: first page, a deep page, a full
//! scroll, and a refresh while scrolled deep.
//!
//! ```text
//! cargo run -p trellis-core --release --example bench_paging -- /path/to/repo
//! cargo run -p trellis-core --release --example bench_paging -- --synthetic 300000
//! cargo run -p trellis-core --release --example bench_paging -- --synthetic 300000 --commit-graph
//! ```
//!
//! `--synthetic N` builds (once, under target/bench-repos/) a repository with
//! N commits: a main line, a side branch merged back every 40 commits, and a
//! long-lived branch every 2 000. Read-only on any repository passed by path.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use trellis_core::{log_page, workspace};

const MORE_PAGE: u64 = 1_000;
const MAX_LOADED: usize = 100_000;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let commit_graph = args.iter().any(|a| a == "--commit-graph");
    let repo = if let Some(i) = args.iter().position(|a| a == "--synthetic") {
        let n: usize = args
            .get(i + 1)
            .and_then(|v| v.parse().ok())
            .unwrap_or(300_000);
        synthetic(n, commit_graph)
    } else {
        PathBuf::from(args.first().expect("repository path or --synthetic N"))
    };
    let root = repo.display().to_string();
    let total = git(&repo, &["rev-list", "--all", "--count"]);
    let graph = if repo.join(".git/objects/info/commit-graph").exists()
        || repo.join(".git/objects/info/commit-graphs").exists()
    {
        "yes"
    } else {
        "no"
    };
    println!("## {}\n", repo.display());
    println!("{total} commits, commit-graph: {graph}\n");
    println!("| Step | Time |\n| --- | ---: |");

    let (snap, t) = timed(|| workspace(&root, 300, true).unwrap());
    row("Open: workspace snapshot (status, refs, first 300)", t);

    let (_, t) = timed(|| trellis_core::log_commits(&root, 5_000, true, "").unwrap());
    row("Before this change: one refresh at the old 5 000 cap", t);

    // Scroll to the bottom (or the in-memory cap), page by page.
    let mut loaded = snap.commits.len();
    let mut state = snap.log_state.clone();
    let mut more = snap.log_more;
    let mut pages = 0u32;
    let mut slowest = Duration::ZERO;
    let started = Instant::now();
    while more && loaded < MAX_LOADED {
        let (page, t) = timed(|| {
            log_page(
                &root,
                true,
                Some(snap.log_tips.clone()),
                loaded as u64,
                MORE_PAGE,
                Some(state.clone()),
            )
            .unwrap()
        });
        slowest = slowest.max(t);
        pages += 1;
        loaded += page.commits.len();
        state = page.state;
        more = page.more;
    }
    let walk = started.elapsed();
    row(
        &format!("Scroll to {loaded} commits: {pages} pages of {MORE_PAGE}, total"),
        walk,
    );
    if pages > 0 {
        row("  per page, average", walk / pages);
        row("  per page, slowest", slowest);
    }

    let (_, t) = timed(|| workspace(&root, 300, true).unwrap());
    row(
        &format!("Refresh while scrolled to {loaded} (first page only)"),
        t,
    );
    println!();
}

fn row(label: &str, t: Duration) {
    println!("| {label} | {} ms |", t.as_millis());
}

fn timed<T>(f: impl FnOnce() -> T) -> (T, Duration) {
    let start = Instant::now();
    let value = f();
    (value, start.elapsed())
}

fn git(dir: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .output()
        .unwrap();
    assert!(out.status.success(), "git {args:?}");
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

fn synthetic(n: usize, commit_graph: bool) -> PathBuf {
    let base = std::env::var_os("TRELLIS_BENCH_ROOT")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("target/bench-repos"));
    let suffix = if commit_graph { "-cg" } else { "" };
    let dir = base.join(format!("paging-{n}{suffix}"));
    if dir.join(".git").exists() {
        return dir.canonicalize().unwrap();
    }
    std::fs::create_dir_all(&dir).unwrap();
    git(&dir, &["init", "-q", "-b", "main"]);
    let mut stream = String::new();
    let mut mark = 0usize;
    let mut main = 0usize;
    let when = 1_600_000_000usize;
    let data = |text: &str| format!("data {}\n{text}\n", text.len());
    for i in 0..n {
        let stamp = format!("committer B <b@example.com> {} +0000\n", when + i * 60);
        if i > 0 && i % 2_000 == 0 {
            // A branch that stays open, so the graph keeps extra lanes.
            stream.push_str(&format!("reset refs/heads/long-{i}\nfrom :{main}\n"));
        }
        if i > 0 && i % 40 == 0 {
            mark += 1;
            let side = mark;
            stream.push_str(&format!("commit refs/heads/side\nmark :{side}\n{stamp}"));
            stream.push_str(&data(&format!("side {i}")));
            stream.push_str(&format!("from :{main}\nM 644 inline side.txt\n"));
            stream.push_str(&data(&i.to_string()));
            mark += 1;
            stream.push_str(&format!("commit refs/heads/main\nmark :{mark}\n{stamp}"));
            stream.push_str(&data(&format!("merge side at {i}")));
            stream.push_str(&format!(
                "from :{main}\nmerge :{side}\nM 644 inline main.txt\n"
            ));
            stream.push_str(&data(&i.to_string()));
            main = mark;
            continue;
        }
        mark += 1;
        stream.push_str(&format!("commit refs/heads/main\nmark :{mark}\n{stamp}"));
        stream.push_str(&data(&format!("main {i}")));
        if main > 0 {
            stream.push_str(&format!("from :{main}\n"));
        }
        stream.push_str("M 644 inline main.txt\n");
        stream.push_str(&data(&i.to_string()));
        main = mark;
    }
    let mut child = Command::new("git")
        .args(["fast-import", "--quiet"])
        .current_dir(&dir)
        .stdin(Stdio::piped())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(stream.as_bytes())
        .unwrap();
    assert!(child.wait().unwrap().success());
    git(&dir, &["reset", "-q", "--hard", "main"]);
    if commit_graph {
        git(&dir, &["commit-graph", "write", "--reachable"]);
    }
    dir.canonicalize().unwrap()
}
