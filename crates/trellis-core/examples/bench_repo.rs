//! Time Trellis reads against a large checkout.
//!
//! ```bash
//! cargo run -p trellis-core --example bench_repo -- /devel/dev/oss/depthai
//! ```
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)] // benchmark helper, not shipped

use std::time::Instant;

fn main() {
    let repo = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "/devel/dev/oss/depthai".into());
    println!("repo: {repo}");

    let t0 = Instant::now();
    let stamp = trellis_core::watch_stamp(&repo).expect("watchStamp");
    println!(
        "watchStamp: {:>7.1} ms  (token {} bytes)",
        t0.elapsed().as_secs_f64() * 1000.0,
        stamp.token.len()
    );

    let t1 = Instant::now();
    let snap = trellis_core::workspace(&repo, 300, true).expect("workspace");
    println!(
        "workspace:  {:>7.1} ms  ({} commits, {} changed paths)",
        t1.elapsed().as_secs_f64() * 1000.0,
        snap.commits.len(),
        snap.status.files.len()
    );

    if let Some(path) = snap
        .commits
        .first()
        .and_then(|_| trellis_core::commit_files(&repo, "HEAD").ok())
        .and_then(|files| files.into_iter().next().map(|file| file.path))
    {
        let t2 = Instant::now();
        let blame = trellis_core::blame(&repo, &path, Some("HEAD")).expect("blame");
        println!(
            "blame {}: {:>7.1} ms  ({} lines{})",
            path,
            t2.elapsed().as_secs_f64() * 1000.0,
            blame.lines.len(),
            if blame.truncated { ", truncated" } else { "" }
        );
    }

    let t3 = Instant::now();
    let more = trellis_core::log_commits(&repo, 1200, true, "").expect("log");
    println!(
        "log 1200:   {:>7.1} ms  ({} commits)",
        t3.elapsed().as_secs_f64() * 1000.0,
        more.len()
    );
}
