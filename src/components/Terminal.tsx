import { createSignal, For, onMount, Show } from "solid-js";
import { errorText, rpc } from "../api";
import { setCenterMode, state, toast } from "../store";
import type { ShellResult } from "../types";

interface Entry {
  command: string;
  result?: ShellResult;
  error?: string;
}

export function TerminalPanel() {
  const [command, setCommand] = createSignal("");
  const [log, setLog] = createSignal<Entry[]>([]);
  const [running, setRunning] = createSignal(false);
  let scroller: HTMLDivElement | undefined;
  let input: HTMLInputElement | undefined;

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
        input?.focus();
      });
    }
  }

  onMount(() => {
    input?.focus();
  });

  return (
    <div class="terminal-panel">
      <header class="editor-chrome">
        <div>
          <h2>Terminal</h2>
          <p class="hint" title={state.summary?.path ?? ""}>
            {state.summary?.path ?? "Repository folder"} · command capture · 60s timeout
          </p>
        </div>
        <div class="modal-actions">
          <button class="btn" type="button" onClick={() => setLog([])}>
            Clear
          </button>
          <button class="btn" type="button" onClick={() => setCenterMode("diff")}>
            Back to Diff
          </button>
        </div>
      </header>

      <div class="terminal-log" ref={scroller}>
        <Show when={log().length === 0}>
          <p class="hint">
            Run shell commands in the repository folder. Output is captured; no interactive prompts — use your system
            terminal for those.
          </p>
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
          ref={input}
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
    </div>
  );
}
