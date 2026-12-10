# Security model

What Trellis protects against, what it does not, and where each defense lives. Please report vulnerabilities privately (GitHub's **Report a vulnerability** on the repository's Security tab, where enabled, or by contacting the maintainer) rather than in a public issue.

## What Trellis can do

Trellis is a local desktop app with the same power as your shell:

- It runs `git` (and `gh`, `git-lfs`) as you, in the repositories you open.
- The **Terminal** panel runs any command you type (`runShell`: `sh -c` / `cmd /C` in the repository root).
- It reads and writes files in the repository (Edit, conflict resolution, restore).

So the security question is: **who other than you can make it do those things?** There are three ways in.

## 1. Content from a repository running as code in the window

File text, commit messages, branch names and diffs all come from the repository, which may come from someone else. If any of it ran as script in the window, it could call `runShell` and run commands.

Defenses:

- **Escaping.** The UI is SolidJS: text in JSX is escaped. The only raw-HTML sinks (`innerHTML`) are syntax-highlighted code in Diff, Edit and the merge editor, and they only receive `highlightCode` output, which escapes everything it does not wrap in its own `<span class="tok-…">`. `tests/highlight.test.mjs` feeds script payloads through every language; `tests/security.test.mjs` fails if any `innerHTML` takes anything other than `highlightCode` output, or if `eval`, `new Function`, `outerHTML`, `insertAdjacentHTML` or `document.write` appear.
- **Content Security Policy** (`src-tauri/tauri.conf.json`): scripts only from the app bundle (`script-src 'self'`, no `unsafe-inline` / `unsafe-eval`), no plugins, frames, `<base>` or form posts, and the window can only connect to itself and Tauri IPC. `tests/security.test.mjs` pins these directives.
- **Images** in the image diff are `data:` URLs in `<img>`, with the MIME type picked by Trellis from the file extension. SVG in `<img>` does not run script.

History: before 0.31.0-alpha.5 several highlighter languages escaped only part of the line, and the window had no CSP, so a crafted file could run script when viewed (see CHANGELOG).

## 2. The repository's own Git settings running commands

Git reads `.git/config` and `.git/hooks` from the repository itself, and some settings are commands:

| Setting | Runs when |
| --- | --- |
| `core.fsmonitor` (a command, not `true`/`false`) | every `git status`, so as soon as Trellis opens the repository |
| `filter.<name>.clean` / `smudge` / `process` | status, add, checkout of matching files |
| `diff.<name>.textconv`, `diff.external` | showing a diff |
| hooks (`.git/hooks/*`, or `core.hooksPath` set in the repository) | commit, merge, checkout, rebase, push |
| `core.sshCommand`, `remote.<name>.uploadpack`, `credential.helper`, … | fetch, pull, push |
| `include.path`, `includeIf.<cond>.path` | can pull in any of the above from another file |

`git clone` never copies these, so repositories you cloned yourself are safe. The risk is a folder that arrived **with** its `.git` directory: an archive, a shared or network drive, a USB stick, a copied VM. Running `git status` in such a folder in a terminal runs its `core.fsmonitor` too. Git's `safe.directory` check only covers folders owned by another user.

Defense (**repository trust**, `crates/trellis-core/src/trust.rs`): before the first `git status`, Trellis reads the repository's local config (`git config --local --list`, which does not follow includes or run anything) and its executable hooks, and if any of them can run a command, it lists them and asks **Trust and open** / **Don't open**. The answer is remembered per repository together with a fingerprint of exactly those settings and hook contents (in `trusted-repos.json` in the Trellis config folder), and Trellis asks again if they change. A global `core.hooksPath` or your own global config is not asked about. The end-to-end test `a repository whose config runs commands is not opened until trusted` checks that the command has not run before you agree.

Limits: `.git/config.worktree`, config that changes after the repository is open, and commands in tracked files you run yourself (build scripts, `.envrc`, editor tasks) are not covered. Trusting a repository is trusting its hooks and filters for as long as they stay the same.

## 3. Other programs on the machine talking to Trellis

- **Desktop app:** the UI talks to the core through Tauri IPC inside the process. There is no listening socket.
- **Browser mode** (`npm run server`, for development): the API listens on `127.0.0.1` only and refuses requests whose `Host` is not loopback (DNS rebinding) or whose `Origin` is another site (other pages in your browser). It has no authentication against other local processes running as you, which could equally run `git` themselves. Do not expose it beyond loopback.

## Secrets

- **Remote logins** typed into the sign-in prompt are passed to the one Git process that needs them through its environment (`askpass.rs`) and are not written to disk by Trellis. Process environments are readable by other processes of the same user. A configured Git credential helper may store a login that worked, as it would in a terminal.
- **AI assist:** the OpenAI-compatible provider sends a truncated diff to the endpoint you configure, only when you press **Ask model**. The API key is read from an environment variable (`TRELLIS_AI_KEY` by default) and never stored. The local draft provider uses no network.
- **Updates** are fetched from GitHub releases and verified against the minisign public key in `tauri.conf.json` before installing.

## Rust code

Workspace lints forbid `unsafe` and deny `unwrap` / `expect` / `panic` outside tests. Paths from the UI must be repository-relative with plain components (`check_rel_path`), revisions are verified with `git rev-parse --verify` before use, and user text passed to Git as a value (search text, pickaxe, paths) is passed as a single argument or after `--`, so it cannot become an option.
