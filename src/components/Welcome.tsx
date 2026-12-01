import { For, Show } from "solid-js";
import { isTauri, pickDirectory, VERSION } from "../api";
import logoUrl from "../assets/logo.svg";
import { openRepo, setDialog, state } from "../store";

export function Welcome() {
  let path = "";
  async function browse() {
    const picked = await pickDirectory();
    if (picked) await openRepo(picked);
  }
  return (
    <main class="welcome">
      <div class="welcome-card">
        <img class="welcome-logo" src={logoUrl} width={72} height={72} alt="" />
        <p class="mark">Trellis</p>
        <h1>A graph for the work in front of you.</h1>
        <p class="lede">
          Open a repository to review history, stage hunks, and commit. Trellis uses system Git by default; if Git
          is missing you can install it or switch to the built-in libgit engine.
        </p>
        <Show when={state.serverOk === false && !isTauri()}>
          <p class="banner">
            The Trellis API is not running. Start it with <code>npm run server</code>, then reload this page.
          </p>
        </Show>
        <form
          class="open-row"
          onSubmit={(event) => {
            event.preventDefault();
            void openRepo(path);
          }}
        >
          <label class="grow">
            <span class="sr">Repository folder</span>
            <input
              placeholder="Path to a repository"
              onInput={(event) => (path = event.currentTarget.value)}
            />
          </label>
          <button class="btn" type="button" onClick={() => void browse()} disabled={!isTauri()}>
            Browse
          </button>
          <button class="btn primary" type="submit">
            Open
          </button>
        </form>
        <div class="welcome-actions">
          <button class="btn ghost" type="button" onClick={() => setDialog({ type: "clone" })}>
            Clone
          </button>
          <button class="btn ghost" type="button" onClick={() => setDialog({ type: "init" })}>
            Init
          </button>
        </div>
        <Show when={state.recent.length > 0}>
          <h2>Recent</h2>
          <ul class="recent">
            <For each={state.recent}>
              {(repo) => (
                <li>
                  <button type="button" onClick={() => void openRepo(repo.path)}>
                    <strong>{repo.name}</strong>
                    <span>{repo.path}</span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <p class="fine">Version {state.version || VERSION}</p>
      </div>
    </main>
  );
}
