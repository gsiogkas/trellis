# Bench players (competitors)

Executable adapters in this directory become extra columns in `bench_suite`.

## Protocol

```bash
./scripts/bench-players/<player> <workflow> <repo> <fixture>
```

Print one line:

```text
ms=12.3
# or
skip=reason
```

## Auto-discovery

- Adapters are included when the same-named binary is on `PATH` (e.g. `lazygit`, `gitui`).
- Override the set with `--players=trellis,git,lazygit,fork`.
- Override the directory with `TRELLIS_BENCH_PLAYERS=/path`.

## Manual JSON (Fork, GitKraken, GitHub Desktop, …)

GUIs without a scriptable API: time them yourself and paste ms into JSON:

```bash
cp scripts/bench-players/manual.example.json /tmp/competitors.json
# edit numbers…
TRELLIS_BENCH_MANUAL=/tmp/competitors.json npm run bench:workflows -- --run --markdown
```

Shape:

```json
{
  "fork": {
    "open_workspace": { "small": 45, "medium": 95, "large": 160, "depthai": 190 },
    "history_page": { "large": 50 }
  }
}
```

Lookup is `.[player].[workflow].[fixture]` (fixture = `small` / `medium` / `large` / `depthai` / …). Use `"*"` as a fixture wildcard. Missing cells become `skip`.

## Shipped adapters

| Player | Coverage |
| --- | --- |
| `lazygit` | `open_workspace` only, and only with a real TTY |
| `gitui` | same |
| *(JSON keys)* | whatever you paste under `TRELLIS_BENCH_MANUAL` |

Raw `git` and Trellis stay built into `bench_suite` (no scripts required).
