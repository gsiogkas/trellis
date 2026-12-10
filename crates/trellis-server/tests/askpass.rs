//! Credentials typed in the UI reach Git through the Trellis askpass helper.
//!
//! The server binary doubles as the helper (it calls
//! `run_askpass_helper_if_requested` first), so these tests drive real Git
//! against it: `git credential fill`, and a fetch from a local HTTP remote that
//! demands Basic auth.

// Test-only file: the helpers below fail the test by panicking, like the tests.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};

use serde_json::json;

fn helper() -> PathBuf {
    PathBuf::from(env!("CARGO_BIN_EXE_trellis-server"))
}

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("trellis-askpass-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn git(dir: &Path, args: &[&str]) {
    let status = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .status()
        .unwrap();
    assert!(status.success(), "git {args:?} failed");
}

#[test]
fn helper_answers_git_credential_prompts() {
    let mut child = Command::new("git")
        // No configured helper may answer first or store the result.
        .args(["-c", "credential.helper=", "credential", "fill"])
        .env("GIT_ASKPASS", helper())
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("TRELLIS_ASKPASS", "1")
        .env("TRELLIS_ASKPASS_USERNAME", "ada")
        .env("TRELLIS_ASKPASS_PASSWORD", "s3cret token")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(b"protocol=https\nhost=example.com\n\n")
        .unwrap();
    let out = child.wait_with_output().unwrap();
    let text = String::from_utf8_lossy(&out.stdout);
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    assert!(text.contains("username=ada\n"), "{text}");
    assert!(text.contains("password=s3cret token\n"), "{text}");
}

#[test]
fn helper_refuses_when_it_has_no_answer() {
    let out = Command::new(helper())
        .arg("Are you sure you want to continue connecting (yes/no)? ")
        .env("TRELLIS_ASKPASS", "1")
        .env("TRELLIS_ASKPASS_USERNAME", "ada")
        .output()
        .unwrap();
    assert!(!out.status.success());
    assert!(out.stdout.is_empty());
}

/// An HTTP remote that answers 401 to everything and records each
/// `Authorization` header Git sends.
fn basic_auth_remote() -> (String, Arc<Mutex<Vec<String>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/repo.git", listener.local_addr().unwrap());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let record = Arc::clone(&seen);
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut line = String::new();
            while reader.read_line(&mut line).is_ok_and(|n| n > 0) {
                if line == "\r\n" {
                    break;
                }
                if let Some(value) = line.strip_prefix("Authorization: ") {
                    record.lock().unwrap().push(value.trim().to_string());
                }
                line.clear();
            }
            let mut stream = stream;
            let _ = stream.write_all(
                b"HTTP/1.1 401 Unauthorized\r\nWWW-Authenticate: Basic realm=\"t\"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            );
        }
    });
    (url, seen)
}

#[test]
fn fetch_without_credentials_fails_fast_and_says_why() {
    let (url, seen) = basic_auth_remote();
    let repo = temp_dir("noauth");
    git(&repo, &["init", "-q"]);
    git(&repo, &["config", "credential.helper", ""]);
    git(&repo, &["remote", "add", "origin", &url]);
    let err = trellis_core::rpc("fetch", json!({ "repo": repo.display().to_string() }))
        .expect_err("fetch must fail without credentials");
    // The UI keys its login prompt off this wording (src/auth.ts).
    let lower = err.to_lowercase();
    assert!(
        lower.contains("could not read username") || lower.contains("terminal prompts disabled"),
        "{err}"
    );
    assert!(seen.lock().unwrap().is_empty());
    let _ = std::fs::remove_dir_all(&repo);
}

#[test]
fn fetch_sends_the_credentials_typed_for_the_call() {
    trellis_core::set_askpass_helper(helper());
    let (url, seen) = basic_auth_remote();
    let repo = temp_dir("auth");
    git(&repo, &["init", "-q"]);
    git(&repo, &["config", "credential.helper", ""]);
    git(&repo, &["remote", "add", "origin", &url]);
    let err = trellis_core::rpc(
        "fetch",
        json!({
            "repo": repo.display().to_string(),
            "auth": { "username": "ada", "password": "tok:en" }
        }),
    )
    .expect_err("the test remote never accepts");
    assert!(
        err.to_lowercase().contains("authentication failed"),
        "{err}"
    );
    let headers = seen.lock().unwrap().clone();
    assert!(
        headers.contains(&format!("Basic {}", base64("ada:tok:en"))),
        "Git did not send the typed credentials; saw {headers:?}"
    );
    let _ = std::fs::remove_dir_all(&repo);
}

fn base64(text: &str) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let bytes = text.as_bytes();
    let mut out = String::new();
    for chunk in bytes.chunks(3) {
        let b = [
            chunk[0],
            *chunk.get(1).unwrap_or(&0),
            *chunk.get(2).unwrap_or(&0),
        ];
        let n = (u32::from(b[0]) << 16) | (u32::from(b[1]) << 8) | u32::from(b[2]);
        for i in 0..4 {
            if i <= chunk.len() {
                out.push(TABLE[((n >> (18 - 6 * i)) & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}
