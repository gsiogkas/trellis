//! Credentials typed into the UI, handed to Git and SSH for one call.
//!
//! Git runs with `GIT_TERMINAL_PROMPT=0`, so a remote that needs a username,
//! password/token or SSH key passphrase fails instead of hanging on a terminal
//! nobody can see. The UI then asks the user and retries the same RPC with an
//! `auth` object. For that one call, Git and SSH get `GIT_ASKPASS` /
//! `SSH_ASKPASS` pointing at the Trellis executable itself, started in helper
//! mode ([`run_if_helper`]): it prints the answer for the prompt it is given
//! and exits.
//!
//! The secrets travel only in the environment of that Git process and its
//! children (readable by the same OS user, like any process environment).
//! Nothing is written to disk; a configured credential helper may still store
//! them after a successful login, as it would in a terminal.

use std::cell::RefCell;
use std::path::PathBuf;
use std::process::Command;
use std::sync::OnceLock;

use serde::Deserialize;

/// Set in the environment of Git when credentials are supplied; tells the
/// Trellis executable it was started as an askpass helper.
pub const HELPER_ENV: &str = "TRELLIS_ASKPASS";
const USERNAME_ENV: &str = "TRELLIS_ASKPASS_USERNAME";
const PASSWORD_ENV: &str = "TRELLIS_ASKPASS_PASSWORD";
const PASSPHRASE_ENV: &str = "TRELLIS_ASKPASS_PASSPHRASE";

/// Credentials for one RPC call. Empty fields are not offered to Git.
#[derive(Debug, Default, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Auth {
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub passphrase: String,
}

static HELPER: OnceLock<PathBuf> = OnceLock::new();

/// Use `path` as the askpass helper instead of the running executable (for
/// tests, or a host whose own executable cannot answer prompts). It must call
/// [`run_if_helper`] first thing. First call wins.
pub fn set_helper(path: PathBuf) {
    let _ = HELPER.set(path);
}

thread_local! {
    static CURRENT: RefCell<Option<Auth>> = const { RefCell::new(None) };
}

/// Run `f` with `auth` applied to every Git process it starts on this thread.
pub(crate) fn with_auth<T>(auth: Option<Auth>, f: impl FnOnce() -> T) -> T {
    let previous = CURRENT.with(|slot| slot.replace(auth));
    let result = f();
    CURRENT.with(|slot| *slot.borrow_mut() = previous);
    result
}

/// Point Git and SSH at the askpass helper when this call carries credentials.
pub(crate) fn apply(cmd: &mut Command) {
    CURRENT.with(|slot| {
        let slot = slot.borrow();
        let Some(auth) = slot.as_ref() else {
            return;
        };
        let Some(helper) = helper_path() else {
            return;
        };
        cmd.env("GIT_ASKPASS", &helper)
            .env("SSH_ASKPASS", &helper)
            // OpenSSH 8.4+: use SSH_ASKPASS even with a terminal and no DISPLAY.
            .env("SSH_ASKPASS_REQUIRE", "force")
            .env(HELPER_ENV, "1");
        for (key, value) in [
            (USERNAME_ENV, &auth.username),
            (PASSWORD_ENV, &auth.password),
            (PASSPHRASE_ENV, &auth.passphrase),
        ] {
            if value.is_empty() {
                cmd.env_remove(key);
            } else {
                cmd.env(key, value);
            }
        }
    });
}

fn helper_path() -> Option<PathBuf> {
    if let Some(path) = HELPER.get() {
        return Some(path.clone());
    }
    std::env::current_exe().ok()
}

/// Which stored answer a Git or SSH prompt asks for.
///
/// Git: `Username for 'https://host': `, `Password for 'https://user@host': `.
/// SSH: `Enter passphrase for key '/home/u/.ssh/id_ed25519': `, `user@host's password: `.
/// Anything else (host key confirmation, OTP codes) gets no answer, so the
/// operation fails instead of agreeing to something the user never saw.
pub fn answer_for(prompt: &str, lookup: impl Fn(&str) -> Option<String>) -> Option<String> {
    let lower = prompt.to_lowercase();
    let key = if lower.contains("username") {
        USERNAME_ENV
    } else if lower.contains("passphrase") {
        PASSPHRASE_ENV
    } else if lower.contains("password") {
        PASSWORD_ENV
    } else {
        return None;
    };
    lookup(key).filter(|value| !value.is_empty())
}

/// If this process was started by Git/SSH as an askpass helper, answer the
/// prompt in `argv[1]` and exit. Call first thing in every Trellis `main`.
pub fn run_if_helper() {
    if std::env::var_os(HELPER_ENV).is_none_or(|value| value != "1") {
        return;
    }
    let prompt = std::env::args().nth(1).unwrap_or_default();
    match answer_for(&prompt, |key| std::env::var(key).ok()) {
        Some(answer) => {
            println!("{answer}");
            std::process::exit(0);
        }
        None => std::process::exit(1),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lookup(key: &str) -> Option<String> {
        match key {
            USERNAME_ENV => Some("ada".into()),
            PASSWORD_ENV => Some("token".into()),
            PASSPHRASE_ENV => Some("secret key".into()),
            _ => None,
        }
    }

    #[test]
    fn answers_git_and_ssh_prompts() {
        assert_eq!(
            answer_for("Username for 'https://example.com': ", lookup).as_deref(),
            Some("ada")
        );
        assert_eq!(
            answer_for("Password for 'https://ada@example.com': ", lookup).as_deref(),
            Some("token")
        );
        assert_eq!(
            answer_for(
                "Enter passphrase for key '/home/ada/.ssh/id_ed25519': ",
                lookup
            )
            .as_deref(),
            Some("secret key")
        );
        assert_eq!(
            answer_for("ada@example.com's password: ", lookup).as_deref(),
            Some("token")
        );
    }

    #[test]
    fn refuses_prompts_it_does_not_recognize() {
        let host_key = "Are you sure you want to continue connecting (yes/no/[fingerprint])? ";
        assert_eq!(answer_for(host_key, lookup), None);
        assert_eq!(answer_for("Verification code: ", lookup), None);
    }

    #[test]
    fn missing_or_empty_answers_are_refused() {
        assert_eq!(answer_for("Username for 'x': ", |_| None), None);
        assert_eq!(
            answer_for("Username for 'x': ", |_| Some(String::new())),
            None
        );
    }

    #[test]
    fn credentials_apply_only_inside_the_call() {
        let auth = Auth {
            username: "ada".into(),
            ..Auth::default()
        };
        let mut inside = Command::new("git");
        with_auth(Some(auth), || apply(&mut inside));
        let envs: Vec<_> = inside.get_envs().collect();
        assert!(envs.iter().any(|(k, _)| *k == "GIT_ASKPASS"));
        assert!(
            envs.iter()
                .any(|(k, v)| *k == USERNAME_ENV && v.is_some_and(|v| v == "ada"))
        );
        // An empty password is removed rather than passed as "".
        assert!(envs.iter().any(|(k, v)| *k == PASSWORD_ENV && v.is_none()));

        let mut outside = Command::new("git");
        apply(&mut outside);
        assert_eq!(outside.get_envs().count(), 0);
    }
}
