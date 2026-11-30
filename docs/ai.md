# AI assistance

Trellis can draft a commit message, explain a diff, or brief the whole repository. The feature is optional and pluggable. Nothing is sent to a model unless you press **Ask model**.

## Local draft

Always available. It looks at the paths and status letters (`M`, `A`, `D`, `R`) and writes a subject plus a short file list. Use it as a starting point and edit the message before committing.

**Explain** uses the same information and stays on the machine.

## Repository insight

**Insight** on the toolbar (or the command palette) builds a briefing from the current branch, upstream ahead/behind, working-tree dirtiness, and the latest commits. The local version never leaves the machine. In the insight dialog, **Ask model** can rewrite that briefing through the OpenAI-compatible provider when a key is set.

## OpenAI-compatible provider

Any server that implements `POST {baseUrl}/chat/completions` can be used: OpenAI, a local model server, or a gateway.

1. Open **AI setup** (in the commit box, or the command palette).
2. Choose **OpenAI-compatible**.
3. Set the base URL (default `https://api.openai.com/v1`) and model name.
4. Name the environment variable that holds the key. The default is `TRELLIS_AI_KEY`.
5. Export that variable before starting Trellis. The key is not written into `assist.json`.

```bash
export TRELLIS_AI_KEY=sk-...
npm run server
```

**Ask model** stays disabled until that variable is set and non-empty. The request includes a truncated diff (about 12,000 characters) and the list of changed paths. The reply replaces the commit message so you can edit it.

If the provider is selected as the default and the key is missing, the error tells you to set the variable or use the local draft. **Draft message** always forces the local provider.

## Settings file

`~/.config/trellis/assist.json` (or `$TRELLIS_CONFIG_DIR/assist.json`):

```json
{
  "provider": "heuristic",
  "baseUrl": "https://api.openai.com/v1",
  "model": "gpt-4o-mini",
  "apiKeyEnv": "TRELLIS_AI_KEY"
}
```

`provider` is `heuristic` or `openai`. Only `http` and `https` base URLs are kept.

## Adding another provider

Implement the call beside `openai_text` in `crates/trellis-core/src/assist.rs`, add an id in `providers()`, and accept it in `sanitize`. The UI already sends an explicit `provider` on each request, so a new id can be offered without changing the RPC shape.
