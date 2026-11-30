import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { errorText, isTauri, rpc } from "../api";
import { setCenterMode, state, toast } from "../store";
import type { ShellResult } from "../types";

interface Entry {
  command: string;
  result?: ShellResult;
  error?: string;
}

type TermMode = "command" | "shell";

export function TerminalPanel() {
  const [mode, setMode] = createSignal<TermMode>("command");
  const [command, setCommand] = createSignal("");
  const [log, setLog] = createSignal<Entry[]>([]);
  const [running, setRunning] = createSignal(false);
  const [ptyOut, setPtyOut] = createSignal("");
  const [ptyLive, setPtyLive] = createSignal(false);
  let scroller: HTMLDivElement | undefined;
  let ptyView: HTMLPreElement | undefined;
  let unlistenData: (() => void) | undefined;
  let unlistenExit: (() => void) | undefined;

  onCleanup(() => {
    void stopPty();
    unlistenData?.();
    unlistenExit?.();
  });

  async function ensureListeners() {
    if (!isTauri() || unlistenData) return;
    const { listen } = await import("@tauri-apps/api/event");
    unlistenData = await listen<string>("pty-data", (event) => {
      setPtyOut((prev) => {
        const next = prev + event.payload;
        return next.length > 400_000 ? next.slice(-300_000) : next;
      });
      queueMicrotask(() => {
        if (ptyView) ptyView.scrollTop = ptyView.scrollHeight;
      });
    });
    unlistenExit = await listen("pty-exit", () => {
      setPtyLive(false);
      setPtyOut((prev) => prev + "\n[shell exited]\n");
    });
  }

  async function startPty() {
    if (!isTauri() || !state.repo) {
      toast("Interactive shell needs the desktop app", "error");
      return;
    }
    await ensureListeners();
    const { invoke } = await import("@tauri-apps/api/core");
    const cols = Math.max(40, Math.floor((ptyView?.clientWidth ?? 640) / 8));
    const rows = Math.max(12, Math.floor((ptyView?.clientHeight ?? 320) / 16));
    try {
      await invoke("pty_start", { cwd: state.repo, cols, rows });
      setPtyOut("");
      setPtyLive(true);
    } catch (error) {
      toast(errorText(error), "error");
    }
  }

  async function stopPty() {
    if (!isTauri()) return;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("pty_kill");
    } catch {
      /* ignore */
    }
    setPtyLive(false);
  }

  async function onPtyKey(event: KeyboardEvent) {
    if (!ptyLive() || !isTauri()) return;
    event.preventDefault();
    let data = "";
    if (event.key === "Enter") data = "\r";
    else if (event.key === "Backspace") data = "\x7f";
    else if (event.key === "Tab") data = "\t";
    else if (event.key === "ArrowUp") data = "\x1b[A";
    else if (event.key === "ArrowDown") data = "\x1b[B";
    else if (event.key === "ArrowRight") data = "\x1b[C";
    else if (event.key === "ArrowLeft") data = "\x1b[D";
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      data = event.key;
    } else if (event.ctrlKey && event.key.length === 1) {
      const code = event.key.toLowerCase().charCodeAt(0) - 96;
      if (code >= 1 && code <= 26) data = String.fromCharCode(code);
    }
    if (!data) return;
    const { invoke } = await import("@tauri-apps/api/core");
    try {
      await invoke("pty_write", { data });
    } catch (error) {
      toast(errorText(error), "error");
    }
  }

  async function run(event?: Event) {
    event?.preventDefault();
    const line = command().trim();
    if (!line || !state.repo || running()) return;
    setRunning(true);
    setCommand("");
    setLog((prev) => [...prev, { command: line }]);
    try {
      const result = await rpc<ShellResult>("runShell", { repo: state.repo, command: line });
      setLog((prev) => {
        const next = prev.slice();
        next[next.length - 1] = { command: line, result };
        return next;
      });
    } catch (error) {
      const message = errorText(error);
      setLog((prev) => {
        const next = prev.slice();
        next[next.length - 1] = { command: line, error: message };
        return next;
      });
      toast(message, "error");
    } finally {
      setRunning(false);
      queueMicrotask(() => {
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      });
    }
  }

  onMount(() => {
    void ensureListeners();
  });

  return (
    <div class="terminal-panel">
      <header class="editor-chrome">
        <div>
          <h2>Terminal</h2>
          <p class="hint" title={state.summary?.path ?? ""}>
            {state.summary?.path ?? "Repository folder"}
            {mode() === "shell" ? " · interactive PTY" : " · command capture · 60s timeout"}
          </p>
        </div>
        <div class="modal-actions">
          <select
            value={mode()}
            onChange={(event) => {
              const next = event.currentTarget.value === "shell" ? "shell" : "command";
              if (next === "command") void stopPty();
              setMode(next);
            }}
          >
            <option value="command">Commands</option>
            <option value="shell">Interactive shell</option>
          </select>
          <Show when={mode() === "shell"}>
            <Show
              when={!ptyLive()}
              fallback={
                <button class="btn" type="button" onClick={() => void stopPty()}>
                  Stop
                </button>
              }
            >
              <button class="btn primary" type="button" onClick={() => void startPty()} disabled={!state.repo}>
                Start shell
              </button>
            </Show>
          </Show>
          <button
            class="btn"
            type="button"
            onClick={() => {
              setLog([]);
              setPtyOut("");
            }}
          >
            Clear
          </button>
          <button class="btn" type="button" onClick={() => setCenterMode("diff")}>
            Back to Diff
          </button>
        </div>
      </header>

      <Show when={mode() === "command"}>
        <div class="terminal-log" ref={scroller}>
          <Show when={log().length === 0}>
            <p class="hint">Run shell commands in the repository folder. Output is captured; no interactive prompts.</p>
          </Show>
          <For each={log()}>
            {(entry) => (
              <article class="terminal-entry">
                <div class="terminal-cmd">
                  <span class="prompt">$</span> {entry.command}
                </div>
                <Show when={entry.error}>
                  <pre class="terminal-err">{entry.error}</pre>
                </Show>
                <Show when={entry.result}>
                  {(result) => (
                    <>
                      <Show when={result().stdout}>
                        <pre class="terminal-out">{result().stdout}</pre>
                      </Show>
                      <Show when={result().stderr}>
                        <pre class="terminal-err">{result().stderr}</pre>
                      </Show>
                      <p class="hint">
                        exit {result().code}
                        {result().truncated ? " · truncated" : ""}
                      </p>
                    </>
                  )}
                </Show>
              </article>
            )}
          </For>
        </div>
        <form class="terminal-input" onSubmit={(event) => void run(event)}>
          <span class="prompt">$</span>
          <input
            value={command()}
            placeholder="git status"
            spellcheck={false}
            disabled={running() || !state.repo}
            onInput={(event) => setCommand(event.currentTarget.value)}
          />
          <button class="btn primary" type="submit" disabled={running() || !command().trim()}>
            Run
          </button>
        </form>
      </Show>

      <Show when={mode() === "shell"}>
        <pre
          class="terminal-log terminal-pty"
          ref={ptyView}
          tabindex="0"
          onKeyDown={(event) => void onPtyKey(event)}
        >
          {ptyOut() ||
            (isTauri()
              ? "Press Start shell for an interactive session in the repo folder."
              : "Interactive shell requires the Trellis desktop app.")}
        </pre>
      </Show>
    </div>
  );
}
