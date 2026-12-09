//! Synthetic small / medium / large repos + workflow timings.
//!
//! Compares Trellis-core RPCs to the raw `git` floor and optional **player
//! adapters** (lazygit, gitui, manual JSON, …). GUI apps without a CLI
//! (Fork, GitKraken, …) plug in via `scripts/bench-players/` adapters.
//!
//! ```bash
//! cargo run -p trellis-core --release --example bench_suite -- --all
//! cargo run -p trellis-core --release --example bench_suite -- --all --players=trellis,git,lazygit,gitui
//! # or: npm run bench:workflows
//! ```
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)] // benchmark helper, not shipped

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

#[derive(Clone)]
struct PlayerSample {
    id: String,
    /// Median ms, or None when the player skipped this workflow.
    ms: Option<f64>,
    skip: Option<String>,
}

struct Timing {
    workflow: &'static str,
    samples: Vec<PlayerSample>,
    note: String,
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let prepare = args.iter().any(|a| a == "--prepare" || a == "--all");
    let run = args.iter().any(|a| a == "--run" || a == "--all") || args.is_empty();
    let markdown = args.iter().any(|a| a == "--markdown");
    let players = parse_players(&args);
    let root = bench_root();

    println!(
        "players: {}",
        players
            .iter()
            .map(|p| p.as_str())
            .collect::<Vec<_>>()
            .join(", ")
    );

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
        let rows = run_workflows(&path, spec.name, &players);
        print_table(&rows, &players);
        all_rows.push((spec.name.to_string(), rows));
        println!();
    }

    // Optional real-world anchors (Linux demo paths, TRELLIS_BENCH_REAL, or real-* under fixtures).
    for (label, path) in discover_real_repos(&root) {
        if path.join(".git").exists() {
            println!("=== real:{} ({}) ===", label, path.display());
            let rows = run_workflows(&path, &label, &players);
            print_table(&rows, &players);
            all_rows.push((format!("real:{label}"), rows));
            println!();
        }
    }

    if markdown {
        print_markdown(&all_rows, &players);
    }

    println!("notes:");
    println!("  • git column = equivalent system-git invocations (no UI),");
    println!("    except auto_refresh = full Trellis workspace (naive poll).");
    println!("  • Extra players = scripts/bench-players/<name> adapters (see docs/benchmarks.md).");
    println!("  • Fork / GitKraken / Desktop: use the `manual` player + JSON timings.");
    println!("  • release profile; median of {} runs after 1 warmup.", RUNS);
}

fn parse_players(args: &[String]) -> Vec<String> {
    let mut requested: Option<Vec<String>> = None;
    for a in args {
        if let Some(rest) = a.strip_prefix("--players=") {
            requested = Some(
                rest.split(',')
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect(),
            );
        }
    }
    let mut players = requested.unwrap_or_else(|| {
        let mut p = vec!["trellis".into(), "git".into()];
        for name in discover_adapters() {
            if !p.iter().any(|x| x == &name) {
                p.push(name);
            }
        }
        p
    });
    if !players.iter().any(|p| p == "trellis") {
        players.insert(0, "trellis".into());
    }
    if !players.iter().any(|p| p == "git") {
        players.insert(1.min(players.len()), "git".into());
    }
    players
}

fn discover_adapters() -> Vec<String> {
    let dir = players_dir();
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut names = Vec::new();
    for ent in entries.flatten() {
        let path = ent.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name.starts_with('.') || name.ends_with(".md") || name.ends_with(".json") {
            continue;
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = ent.metadata().map(|m| m.permissions().mode()).unwrap_or(0);
            if mode & 0o111 == 0 {
                continue;
            }
        }
        // Only auto-include adapters whose CLI is installed (or synthetic *-named).
        if which(name) || name.contains('-') {
            names.push(name.to_string());
        }
    }
    // JSON manual players (Fork, GitKraken, …) when a timings file is set.
    if let Ok(path) = std::env::var("TRELLIS_BENCH_MANUAL")
        && let Ok(text) = fs::read_to_string(&path)
            && let Ok(v) = serde_json::from_str::<serde_json::Value>(&text)
                && let Some(obj) = v.as_object() {
                    for key in obj.keys() {
                        if !names.iter().any(|n| n == key)
                            && key != "trellis"
                            && key != "git"
                        {
                            names.push(key.clone());
                        }
                    }
                }
    names.sort();
    names
}

fn players_dir() -> PathBuf {
    if let Ok(p) = std::env::var("TRELLIS_BENCH_PLAYERS") {
        return PathBuf::from(p);
    }
    let mut p = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    p.pop();
    p.pop();
    p.join("scripts").join("bench-players")
}

fn which(bin: &str) -> bool {
    // Windows-friendly: look along PATH for bin or bin.exe
    let path = std::env::var_os("PATH").unwrap_or_default();
    for dir in std::env::split_paths(&path) {
        if dir.join(bin).is_file() || dir.join(format!("{bin}.exe")).is_file() {
            return true;
        }
    }
    false
}

fn discover_real_repos(fixture_root: &Path) -> Vec<(String, PathBuf)> {
    let mut out = Vec::new();
    let mut push = |label: String, path: PathBuf| {
        if path.join(".git").exists() && !out.iter().any(|(l, p)| l == &label || p == &path) {
            out.push((label, path));
        }
    };

    push(
        "depthai".into(),
        PathBuf::from("/devel/dev/oss/depthai"),
    );
    push(
        "detectron2".into(),
        PathBuf::from("/devel/dev/oss/detectron2_repo"),
    );

    if let Ok(raw) = std::env::var("TRELLIS_BENCH_REAL") {
        for entry in raw.split([';', '\n']) {
            let entry = entry.trim();
            if entry.is_empty() {
                continue;
            }
            // Optional label=path
            let (label, path) = if let Some((l, p)) = entry.split_once('=') {
                (l.trim().to_string(), PathBuf::from(p.trim()))
            } else {
                let p = PathBuf::from(entry);
                let label = p
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("real")
                    .to_string();
                (label, p)
            };
            push(label, path);
        }
    }

    if let Ok(entries) = fs::read_dir(fixture_root) {
        for ent in entries.flatten() {
            let path = ent.path();
            let name = ent.file_name().to_string_lossy().into_owned();
            if name.starts_with("real-") && path.is_dir() {
                let label = name.trim_start_matches("real-").to_string();
                push(label, path);
            }
        }
    }

    out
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
        "v2 commits={} files={} branches={} tags={} dirty={}",
        spec.commits, spec.files, spec.branches, spec.tags, spec.dirty
    );
    if marker.exists()
        && let Ok(got) = fs::read_to_string(&marker)
            && got.trim() == expected {
                println!("  {} ok (cached)", spec.name);
                return;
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
    // Avoid deprecated core.fsyncObjectFiles (breaks some clients' rev-parse parsing).
    let _ = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["config", "--unset", "core.fsyncObjectFiles"])
        .status();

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

fn run_workflows(repo: &Path, fixture: &str, players: &[String]) -> Vec<Timing> {
    let root = repo.display().to_string();
    let blame_path = first_tracked_file(repo);
    let dirty_path = first_dirty_file(&root).or_else(|| blame_path.clone());

    // Warm git + Trellis once.
    let _ = trellis_core::watch_stamp(&root);
    let _ = git_time(repo, &["status", "--porcelain=v1", "-z"]);

    let mut out = Vec::new();

    out.push(measure_pair(
        "open_workspace",
        "status + log300 + refs (Trellis Snapshot)",
        players,
        repo,
        fixture,
        || {
            trellis_core::workspace(&root, 300, true).expect("workspace");
        },
        || {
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

    out.push(measure_pair(
        "auto_refresh",
        "watchStamp vs Trellis workspace (poll savings)",
        players,
        repo,
        fixture,
        || {
            trellis_core::watch_stamp(&root).expect("watch");
        },
        || {
            trellis_core::workspace(&root, 300, true).expect("workspace");
        },
    ));

    out.push(measure_pair(
        "history_page",
        "log 300 all refs",
        players,
        repo,
        fixture,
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

    out.push(measure_pair(
        "history_deep",
        "log 1200 all refs",
        players,
        repo,
        fixture,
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

    out.push(measure_pair(
        "inspect_commit",
        "commit_files HEAD",
        players,
        repo,
        fixture,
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
        out.push(measure_pair(
            "view_diff",
            "unstaged file diff",
            players,
            repo,
            fixture,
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
        out.push(measure_pair(
            "blame_file",
            "blame --line-porcelain",
            players,
            repo,
            fixture,
            move || {
                trellis_core::blame(&root_blame, &p, Some("HEAD")).expect("blame");
            },
            move || {
                git_run(repo, &["blame", "--line-porcelain", "HEAD", "--", &p2]);
            },
        ));
    }

    out.push(measure_pair(
        "find_file",
        "list_files query",
        players,
        repo,
        fixture,
        || {
            trellis_core::list_files(&root, "file_", 80).expect("list");
        },
        || {
            git_run(repo, &["ls-files"]);
        },
    ));

    out.push(measure_pair(
        "search_history",
        "log --grep",
        players,
        repo,
        fixture,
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

    out.push(measure_pair(
        "branch_sidebar",
        "branches + tags + remotes",
        players,
        repo,
        fixture,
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

fn measure_pair(
    name: &'static str,
    note: &str,
    players: &[String],
    repo: &Path,
    fixture: &str,
    mut trellis: impl FnMut(),
    mut git_fn: impl FnMut(),
) -> Timing {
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

    let mut samples = Vec::new();
    for player in players {
        match player.as_str() {
            "trellis" => samples.push(PlayerSample {
                id: player.clone(),
                ms: Some(median_ms(&t_samples)),
                skip: None,
            }),
            "git" => samples.push(PlayerSample {
                id: player.clone(),
                ms: Some(median_ms(&g_samples)),
                skip: None,
            }),
            other => samples.push(run_adapter(other, name, repo, fixture)),
        }
    }

    Timing {
        workflow: name,
        samples,
        note: note.to_string(),
    }
}

fn run_adapter(player: &str, workflow: &str, repo: &Path, fixture: &str) -> PlayerSample {
    let script = players_dir().join(player);
    if script.exists() {
        let _ = invoke_adapter(&script, workflow, repo, fixture);
        let mut samples = Vec::new();
        let mut skip: Option<String> = None;
        for _ in 0..RUNS {
            match invoke_adapter(&script, workflow, repo, fixture) {
                Ok(ms) => samples.push(Duration::from_secs_f64(ms / 1000.0)),
                Err(reason) => {
                    skip = Some(reason);
                    break;
                }
            }
        }
        return if let Some(reason) = skip {
            PlayerSample {
                id: player.to_string(),
                ms: None,
                skip: Some(reason),
            }
        } else {
            PlayerSample {
                id: player.to_string(),
                ms: Some(median_ms(&samples)),
                skip: None,
            }
        };
    }

    // Fallback: TRELLIS_BENCH_MANUAL JSON timings for GUI competitors.
    match lookup_manual(player, workflow, fixture) {
        Ok(ms) => PlayerSample {
            id: player.to_string(),
            ms: Some(ms),
            skip: None,
        },
        Err(reason) => PlayerSample {
            id: player.to_string(),
            ms: None,
            skip: Some(reason),
        },
    }
}

fn lookup_manual(player: &str, workflow: &str, fixture: &str) -> Result<f64, String> {
    let path = std::env::var("TRELLIS_BENCH_MANUAL")
        .map_err(|_| "no adapter script and TRELLIS_BENCH_MANUAL unset".to_string())?;
    let text = fs::read_to_string(&path).map_err(|e| format!("manual file: {e}"))?;
    let v: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("manual json: {e}"))?;
    let ms = v
        .get(player)
        .and_then(|p| p.get(workflow))
        .and_then(|w| w.get(fixture).or_else(|| w.get("*")))
        .and_then(|x| x.as_f64())
        .ok_or_else(|| format!("no manual timing for {player}/{workflow}/{fixture}"))?;
    Ok(ms)
}

fn invoke_adapter(
    script: &Path,
    workflow: &str,
    repo: &Path,
    fixture: &str,
) -> Result<f64, String> {
    let out = Command::new(script)
        .arg(workflow)
        .arg(repo)
        .arg(fixture)
        .env("TRELLIS_BENCH_WORKFLOW", workflow)
        .env("TRELLIS_BENCH_REPO", repo)
        .env("TRELLIS_BENCH_FIXTURE", fixture)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| format!("spawn: {e}"))?;
    let text = String::from_utf8_lossy(&out.stdout);
    for line in text.lines() {
        let line = line.trim();
        if let Some(rest) = line.strip_prefix("skip=") {
            return Err(rest.to_string());
        }
        if let Some(rest) = line.strip_prefix("ms=") {
            return rest
                .parse::<f64>()
                .map_err(|_| format!("bad ms line: {line}"));
        }
    }
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!(
            "adapter exit {}: {}",
            out.status.code().unwrap_or(-1),
            err.trim()
        ));
    }
    Err("adapter printed neither ms= nor skip=".into())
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

fn print_table(rows: &[Timing], players: &[String]) {
    print!("{:<16}", "workflow");
    for p in players {
        print!(" {:>10}", p);
    }
    println!("  notes");
    for r in rows {
        print!("{:<16}", r.workflow);
        for p in players {
            let cell = r
                .samples
                .iter()
                .find(|s| s.id == *p)
                .map(format_sample)
                .unwrap_or_else(|| "—".into());
            print!(" {:>10}", cell);
        }
        println!("  {}", r.note);
    }
}

fn format_sample(s: &PlayerSample) -> String {
    if let Some(ms) = s.ms {
        format!("{ms:.1}ms")
    } else if let Some(skip) = &s.skip {
        let short = if skip.len() > 8 {
            format!("{}…", &skip[..7])
        } else {
            skip.clone()
        };
        format!("skip:{short}")
    } else {
        "—".into()
    }
}

fn print_markdown(all: &[(String, Vec<Timing>)], players: &[String]) {
    println!("<!-- bench_suite markdown -->");
    for (label, rows) in all {
        println!("\n### {label}\n");
        print!("| Workflow |");
        for p in players {
            print!(" {p} |");
        }
        println!();
        print!("| --- |");
        for _ in players {
            print!(" ---: |");
        }
        println!();
        for r in rows {
            print!("| `{}` |", r.workflow);
            for p in players {
                let cell = r
                    .samples
                    .iter()
                    .find(|s| s.id == *p)
                    .map(|s| match (&s.ms, &s.skip) {
                        (Some(ms), _) => format!(" {ms:.1} ms |"),
                        (_, Some(skip)) => format!(" skip ({skip}) |"),
                        _ => " — |".into(),
                    })
                    .unwrap_or_else(|| " — |".into());
                print!("{cell}");
            }
            println!();
        }
    }
}
