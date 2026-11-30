//! Synthetic small / medium / large repos + workflow timings.
//!
//! Compares Trellis-core RPCs to the raw `git` commands every major client
//! ultimately pays for (Fork, GitKraken, GitHub Desktop, Sublime Merge, …).
//! GUI frame time is out of scope; this measures the Git round-trips that
//! dominate open / refresh / history / blame / diff.
//!
//! ```bash
//! cargo run -p trellis-core --release --example bench_suite -- --all
//! # or: npm run bench:workflows
//! ```

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[derive(Clone, Copy)]
struct SizeSpec {
    name: &'static str,
    commits: u32,
    files: u32,
    branches: u32,
    tags: u32,
    dirty: u32,
}

const SIZES: &[SizeSpec] = &[
    SizeSpec {
        name: "small",
        commits: 50,
        files: 24,
        branches: 2,
        tags: 2,
        dirty: 6,
    },
    SizeSpec {
        name: "medium",
        commits: 500,
        files: 120,
        branches: 6,
        tags: 8,
        dirty: 40,
    },
    SizeSpec {
        name: "large",
        commits: 2_500,
        files: 400,
        branches: 12,
        tags: 20,
        dirty: 120,
    },
];

struct Timing {
    workflow: &'static str,
    trellis_ms: f64,
    git_ms: f64,
    note: String,
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let prepare = args.iter().any(|a| a == "--prepare" || a == "--all");
    let run = args.iter().any(|a| a == "--run" || a == "--all") || args.is_empty();
    let markdown = args.iter().any(|a| a == "--markdown");
    let root = bench_root();

    if prepare {
        println!("fixtures → {}", root.display());
        for spec in SIZES {
            ensure_fixture(&root, *spec);
        }
        println!();
    }

    if !run {
        return;
    }

    let mut all_rows: Vec<(String, Vec<Timing>)> = Vec::new();

    for spec in SIZES {
        let path = root.join(spec.name);
        if !path.join(".git").exists() {
            eprintln!(
                "missing fixture {}; run with --prepare first",
                path.display()
            );
            std::process::exit(1);
        }
        println!(
            "=== {} ({} commits / {} files / {} dirty) ===",
            spec.name, spec.commits, spec.files, spec.dirty
        );
        let rows = run_workflows(&path, *spec);
        print_table(&rows);
        all_rows.push((spec.name.to_string(), rows));
        println!();
    }

    // Optional real-world anchors if present on this machine.
    for (label, path) in [
        ("depthai", PathBuf::from("/devel/dev/oss/depthai")),
        ("detectron2", PathBuf::from("/devel/dev/oss/detectron2_repo")),
    ] {
        if path.join(".git").exists() {
            println!("=== real:{} ({}) ===", label, path.display());
            let rows = run_workflows(
                &path,
                SizeSpec {
                    name: label,
                    commits: 0,
                    files: 0,
                    branches: 0,
                    tags: 0,
                    dirty: 0,
                },
            );
            print_table(&rows);
            all_rows.push((format!("real:{label}"), rows));
            println!();
        }
    }

    if markdown {
        print_markdown(&all_rows);
    }

    println!("notes:");
    println!("  • git column = equivalent system-git invocations (no UI),");
    println!("    except auto_refresh = full Trellis workspace (naive poll).");
    println!("  • Fork / GitKraken / GitHub Desktop / Sublime Merge share the git floor;");
    println!("    Trellis aims to stay near it (watchStamp poll, paged history).");
    println!("  • release profile; median of {} runs after 1 warmup.", RUNS);
}

fn bench_root() -> PathBuf {
    if let Ok(p) = std::env::var("TRELLIS_BENCH_ROOT") {
        return PathBuf::from(p);
    }
    let mut p = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    p.pop(); // crates
    p.pop(); // repo root
    p.join("target").join("bench-repos")
}

fn ensure_fixture(root: &Path, spec: SizeSpec) {
    let dir = root.join(spec.name);
    let marker = dir.join(".trellis-bench");
    let expected = format!(
        "v1 commits={} files={} branches={} tags={} dirty={}",
        spec.commits, spec.files, spec.branches, spec.tags, spec.dirty
    );
    if marker.exists() {
        if let Ok(got) = fs::read_to_string(&marker) {
            if got.trim() == expected {
                println!("  {} ok (cached)", spec.name);
                return;
            }
        }
    }
    println!("  {} building…", spec.name);
    let t0 = Instant::now();
    build_fixture(&dir, spec);
    fs::write(&marker, format!("{expected}\n")).expect("marker");
    println!("  {} ready in {:.1}s", spec.name, t0.elapsed().as_secs_f64());
}

fn build_fixture(dir: &Path, spec: SizeSpec) {
    let _ = fs::remove_dir_all(dir);
    fs::create_dir_all(dir).expect("mkdir");
    git(dir, &["init", "-b", "main"]);
    git(dir, &["config", "user.email", "bench@trellis.local"]);
    git(dir, &["config", "user.name", "Trellis Bench"]);
    git(dir, &["config", "commit.gpgsign", "false"]);
    git(dir, &["config", "core.fsyncObjectFiles", "false"]);

    // History via fast-import: seed all files once, then one changed blob per commit.
    let mut child = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["fast-import", "--quiet", "--done"])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .expect("fast-import");
    {
        let stdin = child.stdin.as_mut().expect("stdin");
        let mut bodies: Vec<String> = (0..spec.files)
            .map(|i| format!("# file {i}\nline 0\n"))
            .collect();
        let mut next_mark: u32 = 1;
        let mut prev_commit: Option<u32> = None;
        let mut branch_marks: Vec<(String, u32)> = Vec::new();
        let mut tag_marks: Vec<(String, u32, u32)> = Vec::new();

        for c in 0..spec.commits {
            let commit_mark = next_mark;
            next_mark += 1;

            if c == 0 {
                let mut blob_marks = Vec::with_capacity(bodies.len());
                for body in &bodies {
                    let blob = next_mark;
                    next_mark += 1;
                    writeln!(stdin, "blob").unwrap();
                    writeln!(stdin, "mark :{blob}").unwrap();
                    writeln!(stdin, "data {}", body.len()).unwrap();
                    write!(stdin, "{body}").unwrap();
                    blob_marks.push(blob);
                }
                write_commit(stdin, commit_mark, prev_commit, c, |stdin| {
                    for (i, blob) in blob_marks.iter().enumerate() {
                        writeln!(stdin, "M 100644 :{blob} {}", file_path(i as u32)).unwrap();
                    }
                });
            } else {
                let touch = (c as usize) % bodies.len();
                bodies[touch].push_str(&format!("commit {c}\n"));
                let blob = next_mark;
                next_mark += 1;
                writeln!(stdin, "blob").unwrap();
                writeln!(stdin, "mark :{blob}").unwrap();
                writeln!(stdin, "data {}", bodies[touch].len()).unwrap();
                write!(stdin, "{}", bodies[touch]).unwrap();
                write_commit(stdin, commit_mark, prev_commit, c, |stdin| {
                    writeln!(
                        stdin,
                        "M 100644 :{blob} {}",
                        file_path(touch as u32)
                    )
                    .unwrap();
                });
            }

            prev_commit = Some(commit_mark);

            for b in 0..spec.branches {
                let at = (spec.commits / (spec.branches + 1)) * (b + 1);
                if c == at {
                    branch_marks.push((format!("topic/{b}"), commit_mark));
                }
            }
            for t in 0..spec.tags {
                let at = (spec.commits / (spec.tags + 1)) * (t + 1);
                if c == at {
                    tag_marks.push((format!("v0.{t}.0"), commit_mark, t));
                }
            }

            if c > 0 && c % 500 == 0 {
                eprint!(".");
                let _ = std::io::stderr().flush();
            }
        }
        if spec.commits > 500 {
            eprintln!();
        }

        for (name, m) in &branch_marks {
            writeln!(stdin, "reset refs/heads/{name}").unwrap();
            writeln!(stdin, "from :{m}").unwrap();
            writeln!(stdin).unwrap();
        }
        for (name, m, t) in &tag_marks {
            let msg = format!("tag {t}");
            writeln!(stdin, "tag {name}").unwrap();
            writeln!(stdin, "from :{m}").unwrap();
            writeln!(
                stdin,
                "tagger Trellis Bench <bench@trellis.local> 1700000000 +0000"
            )
            .unwrap();
            writeln!(stdin, "data {}", msg.len()).unwrap();
            write!(stdin, "{msg}").unwrap();
            writeln!(stdin).unwrap();
        }
        writeln!(stdin, "done").unwrap();
    }
    let status = child.wait_with_output().expect("fast-import wait");
    if !status.status.success() {
        panic!(
            "fast-import failed: {}",
            String::from_utf8_lossy(&status.stderr)
        );
    }
    git(dir, &["checkout", "-f", "main"]);

    for d in 0..spec.dirty {
        let i = (d * 3) % spec.files;
        let path = dir.join(file_path(i));
        let mut body = fs::read_to_string(&path).unwrap_or_default();
        body.push_str(&format!("dirty {d}\n"));
        write_file(&path, &body);
    }
    for u in 0..(spec.dirty.min(8)) {
        write_file(
            &dir.join(format!("untracked_{u}.txt")),
            &format!("scratch {u}\n"),
        );
    }
}

fn write_commit(
    stdin: &mut impl Write,
    commit_mark: u32,
    prev: Option<u32>,
    c: u32,
    files: impl FnOnce(&mut dyn Write),
) {
    writeln!(stdin, "commit refs/heads/main").unwrap();
    writeln!(stdin, "mark :{commit_mark}").unwrap();
    let epoch = 1_700_000_000u64 + u64::from(c);
    writeln!(
        stdin,
        "committer Trellis Bench <bench@trellis.local> {epoch} +0000"
    )
    .unwrap();
    let msg = if c == 0 {
        "seed".to_string()
    } else {
        format!("c{c}")
    };
    writeln!(stdin, "data {}", msg.len()).unwrap();
    write!(stdin, "{msg}").unwrap();
    if let Some(prev) = prev {
        writeln!(stdin, "from :{prev}").unwrap();
    }
    files(stdin);
    writeln!(stdin).unwrap();
}

fn file_path(i: u32) -> String {
    format!("src/mod{:02}/file_{:04}.txt", i % 16, i)
}

fn write_file(path: &Path, body: &str) {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).ok();
    }
    fs::write(path, body).expect("write");
}

fn git(dir: &Path, args: &[&str]) {
    let status = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .env("GIT_AUTHOR_NAME", "Trellis Bench")
        .env("GIT_AUTHOR_EMAIL", "bench@trellis.local")
        .env("GIT_COMMITTER_NAME", "Trellis Bench")
        .env("GIT_COMMITTER_EMAIL", "bench@trellis.local")
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .status()
        .unwrap_or_else(|e| panic!("git {args:?}: {e}"));
    assert!(status.success(), "git {args:?} failed in {}", dir.display());
}

const RUNS: u32 = 5;

fn run_workflows(repo: &Path, _spec: SizeSpec) -> Vec<Timing> {
    let root = repo.display().to_string();
    let blame_path = first_tracked_file(repo);
    let dirty_path = first_dirty_file(&root).or_else(|| blame_path.clone());

    // Warm git + Trellis once.
    let _ = trellis_core::watch_stamp(&root);
    let _ = git_time(repo, &["status", "--porcelain=v1", "-z"]);

    let mut out = Vec::new();

    out.push(measure(
        "open_workspace",
        "status + log300 + refs (Trellis Snapshot)",
        || {
            trellis_core::workspace(&root, 300, true).expect("workspace");
        },
        || {
            // Closest “open folder” cost without Trellis parse/graph.
            git_run(repo, &["status", "--porcelain=v1", "-z"]);
            git_run(
                repo,
                &[
                    "log",
                    "--branches",
                    "--tags",
                    "--remotes",
                    "--date-order",
                    "-n",
                    "300",
                    "--pretty=format:%H",
                ],
            );
            git_run(repo, &["branch", "-a"]);
            git_run(repo, &["tag", "-l"]);
            git_run(repo, &["remote", "-v"]);
            git_run(repo, &["stash", "list"]);
        },
    ));

    // Poll savings: watchStamp vs a full Trellis workspace (what a naive GUI
    // reloads every tick). Second column is labeled "git" in the table but here
    // it is the full-refresh cost inside Trellis.
    out.push(measure(
        "auto_refresh",
        "watchStamp vs Trellis workspace (poll savings)",
        || {
            trellis_core::watch_stamp(&root).expect("watch");
        },
        || {
            trellis_core::workspace(&root, 300, true).expect("workspace");
        },
    ));

    out.push(measure(
        "history_page",
        "log 300 all refs",
        || {
            trellis_core::log_commits(&root, 300, true, "").expect("log");
        },
        || {
            git_run(
                repo,
                &[
                    "log",
                    "--branches",
                    "--tags",
                    "--remotes",
                    "--date-order",
                    "-n",
                    "300",
                    "--pretty=format:%H%x1f%s",
                ],
            );
        },
    ));

    out.push(measure(
        "history_deep",
        "log 1200 all refs",
        || {
            trellis_core::log_commits(&root, 1200, true, "").expect("log");
        },
        || {
            git_run(
                repo,
                &[
                    "log",
                    "--branches",
                    "--tags",
                    "--remotes",
                    "--date-order",
                    "-n",
                    "1200",
                    "--pretty=format:%H%x1f%s",
                ],
            );
        },
    ));

    out.push(measure(
        "inspect_commit",
        "commit_files HEAD",
        || {
            trellis_core::commit_files(&root, "HEAD").expect("files");
        },
        || {
            git_run(
                repo,
                &[
                    "diff-tree",
                    "--no-commit-id",
                    "--root",
                    "-r",
                    "--name-status",
                    "HEAD",
                ],
            );
        },
    ));

    if let Some(ref path) = dirty_path {
        let p = path.clone();
        let p2 = path.clone();
        let root_diff = root.clone();
        out.push(measure(
            "view_diff",
            "unstaged file diff",
            move || {
                trellis_core::diff(&root_diff, None, Some(&p), false).expect("diff");
            },
            move || {
                git_run(repo, &["diff", "--no-ext-diff", "--", &p2]);
            },
        ));
    }

    if let Some(ref path) = blame_path {
        let p = path.clone();
        let p2 = path.clone();
        let root_blame = root.clone();
        out.push(measure(
            "blame_file",
            "blame --line-porcelain",
            move || {
                trellis_core::blame(&root_blame, &p, Some("HEAD")).expect("blame");
            },
            move || {
                git_run(repo, &["blame", "--line-porcelain", "HEAD", "--", &p2]);
            },
        ));
    }

    out.push(measure(
        "find_file",
        "list_files query",
        || {
            trellis_core::list_files(&root, "file_", 80).expect("list");
        },
        || {
            git_run(repo, &["ls-files"]);
        },
    ));

    out.push(measure(
        "search_history",
        "log --grep",
        || {
            trellis_core::log_commits(&root, 300, true, "c1").expect("grep");
        },
        || {
            git_run(
                repo,
                &[
                    "log",
                    "--branches",
                    "--tags",
                    "--grep=c1",
                    "-n",
                    "300",
                    "--pretty=format:%H",
                ],
            );
        },
    ));

    out.push(measure(
        "branch_sidebar",
        "branches + tags + remotes",
        || {
            let _ = trellis_core::branches(&root).expect("branches");
            let _ = trellis_core::tags(&root).expect("tags");
            let _ = trellis_core::remotes(&root).expect("remotes");
        },
        || {
            git_run(repo, &["for-each-ref", "--format=%(refname)", "refs/heads"]);
            git_run(repo, &["for-each-ref", "--format=%(refname)", "refs/tags"]);
            git_run(repo, &["remote", "-v"]);
        },
    ));

    out
}

fn first_tracked_file(repo: &Path) -> Option<String> {
    let out = Command::new("git")
        .arg("-C")
        .arg(repo)
        .args(["ls-files"])
        .output()
        .ok()?;
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .find(|l| l.ends_with(".txt") && l.starts_with("src/"))
        .map(|s| s.to_string())
}

fn first_dirty_file(repo: &str) -> Option<String> {
    let status = trellis_core::status(repo).ok()?;
    status
        .files
        .into_iter()
        .find(|f| !f.untracked && f.path.ends_with(".txt"))
        .map(|f| f.path)
}

fn measure(
    name: &'static str,
    note: &str,
    mut trellis: impl FnMut(),
    mut git_fn: impl FnMut(),
) -> Timing {
    // Warmup
    trellis();
    git_fn();

    let mut t_samples = Vec::with_capacity(RUNS as usize);
    let mut g_samples = Vec::with_capacity(RUNS as usize);
    for _ in 0..RUNS {
        let t0 = Instant::now();
        trellis();
        t_samples.push(t0.elapsed());

        let t1 = Instant::now();
        git_fn();
        g_samples.push(t1.elapsed());
    }
    Timing {
        workflow: name,
        trellis_ms: median_ms(&t_samples),
        git_ms: median_ms(&g_samples),
        note: note.to_string(),
    }
}

fn median_ms(samples: &[Duration]) -> f64 {
    let mut v: Vec<f64> = samples.iter().map(|d| d.as_secs_f64() * 1000.0).collect();
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    v[v.len() / 2]
}

fn git_run(repo: &Path, args: &[&str]) {
    let status = Command::new("git")
        .arg("-C")
        .arg(repo)
        .args(args)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .expect("git");
    assert!(status.success() || status.code() == Some(1), "git {args:?}");
}

fn git_time(repo: &Path, args: &[&str]) -> Duration {
    let t0 = Instant::now();
    git_run(repo, args);
    t0.elapsed()
}

fn print_table(rows: &[Timing]) {
    println!(
        "{:<16} {:>10} {:>10} {:>8}  {}",
        "workflow", "trellis", "git", "vs git", "notes"
    );
    for r in rows {
        let ratio = if r.git_ms > 0.05 {
            format!("{:.2}x", r.trellis_ms / r.git_ms)
        } else {
            "n/a".into()
        };
        println!(
            "{:<16} {:>8.1}ms {:>8.1}ms {:>8}  {}",
            r.workflow, r.trellis_ms, r.git_ms, ratio, r.note
        );
    }
}

fn print_markdown(all: &[(String, Vec<Timing>)]) {
    println!("<!-- bench_suite markdown -->");
    for (label, rows) in all {
        println!("\n### {label}\n");
        println!("| Workflow | Trellis | git | vs git |");
        println!("| --- | ---: | ---: | ---: |");
        for r in rows {
            let ratio = if r.git_ms > 0.05 {
                format!("{:.2}×", r.trellis_ms / r.git_ms)
            } else {
                "n/a".into()
            };
            println!(
                "| `{}` | {:.1} ms | {:.1} ms | {} |",
                r.workflow, r.trellis_ms, r.git_ms, ratio
            );
        }
    }
}
