import { createMemo, createSignal, For, Show } from "solid-js";
import { errorText, rpc } from "../api";
import type { CommitHeatmap, DayCommit } from "../types";
import { selectCommit, state, toast } from "../store";
import { Tip } from "./Tip";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const YEAR_OPTIONS = [1, 2, 3, 5, 10] as const;

function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

function level(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  const ratio = count / max;
  if (ratio <= 0.2) return 1;
  if (ratio <= 0.4) return 2;
  if (ratio <= 0.7) return 3;
  return 4;
}

export function CommitHeatmapView(props: {
  heat: CommitHeatmap;
  years: number;
  onYears: (years: number) => void;
}) {
  const [activeDate, setActiveDate] = createSignal<string | null>(null);
  const [dayCommits, setDayCommits] = createSignal<DayCommit[]>([]);
  const [loadingDay, setLoadingDay] = createSignal(false);
  const [hoverDate, setHoverDate] = createSignal<string | null>(null);
  const [hoverLines, setHoverLines] = createSignal<string[]>([]);
  const previewCache = new Map<string, DayCommit[]>();
  let hoverTimer: number | undefined;

  const weeks = createMemo(() => {
    const days = props.heat.days;
    if (!days.length) return [] as Array<Array<{ date: string; count: number } | null>>;
    const startPad = weekday(days[0].date);
    const cells: Array<{ date: string; count: number } | null> = [];
    for (let i = 0; i < startPad; i++) cells.push(null);
    for (const day of days) cells.push(day);
    const out: Array<Array<{ date: string; count: number } | null>> = [];
    for (let i = 0; i < cells.length; i += 7) {
      out.push(cells.slice(i, i + 7));
    }
    while (out.length && out[out.length - 1].length < 7) {
      out[out.length - 1].push(null);
    }
    return out;
  });

  function hoverSummary(date: string, count: number, rows: DayCommit[]): string[] {
    if (count <= 0) return [`${date}: no commits`];
    const head = [`${date}: ${count} commit${count === 1 ? "" : "s"}`];
    const lines = rows.slice(0, 5).map((c) => `${c.short} · ${c.author} — ${c.subject || "(no subject)"}`);
    if (count > lines.length) lines.push(`…and ${count - lines.length} more`);
    return [...head, ...lines];
  }

  async function loadDay(date: string, limit = 20): Promise<DayCommit[]> {
    const cached = previewCache.get(date);
    if (cached) return cached;
    if (!state.repo) return [];
    const rows = await rpc<DayCommit[]>("commitsOnDay", { repo: state.repo, date, limit });
    previewCache.set(date, rows);
    return rows;
  }

  function onCellEnter(date: string, count: number) {
    window.clearTimeout(hoverTimer);
    setHoverDate(date);
    const cached = previewCache.get(date);
    if (cached) {
      setHoverLines(hoverSummary(date, count, cached));
      return;
    }
    setHoverLines([`${date}: ${count} commit${count === 1 ? "" : "s"}`, "Loading…"]);
    hoverTimer = window.setTimeout(() => {
      void (async () => {
        try {
          const rows = await loadDay(date, Math.min(8, Math.max(count, 1)));
          if (hoverDate() !== date) return;
          setHoverLines(hoverSummary(date, count, rows));
        } catch {
          if (hoverDate() !== date) return;
          setHoverLines([`${date}: ${count} commit${count === 1 ? "" : "s"}`]);
        }
      })();
    }, 180);
  }

  function onCellLeave(date: string) {
    window.clearTimeout(hoverTimer);
    if (hoverDate() === date) {
      setHoverDate(null);
      setHoverLines([]);
    }
  }

  async function openDay(date: string, count: number) {
    if (!state.repo || count <= 0) {
      setActiveDate(date);
      setDayCommits([]);
      return;
    }
    if (activeDate() === date) {
      setActiveDate(null);
      setDayCommits([]);
      return;
    }
    setActiveDate(date);
    setLoadingDay(true);
    try {
      const rows = await loadDay(date, 20);
      if (activeDate() !== date) return;
      setDayCommits(rows);
    } catch (error) {
      toast(errorText(error), "error");
      setDayCommits([]);
    } finally {
      setLoadingDay(false);
    }
  }

  return (
    <div class="heatmap">
      <div class="heatmap-head">
        <div class="heatmap-title-row">
          <strong>Commit activity</strong>
          <Tip
            title="Commit heatmap"
            body="Each square is a day. Darker means more commits (author date, all branches/tags). Click a day to list commits. Longer ranges are slower on huge repos."
          />
        </div>
        <label class="heatmap-years">
          Range
          <select
            value={String(props.years)}
            onChange={(event) => props.onYears(Number(event.currentTarget.value) || 1)}
          >
            <For each={[...YEAR_OPTIONS]}>
              {(y) => <option value={y}>{y === 1 ? "1 year" : `${y} years`}</option>}
            </For>
          </select>
        </label>
        <span class="hint">
          {props.heat.from.slice(0, 10)} → {props.heat.to.slice(0, 10)}
        </span>
      </div>
      <div class="heatmap-body">
        <div class="heatmap-dows" aria-hidden="true">
          <For each={WEEKDAYS}>{(d) => <span>{d[0]}</span>}</For>
        </div>
        <div class="heatmap-grid" role="list" aria-label="Commit activity heatmap">
          <For each={weeks()}>
            {(week) => (
              <div class="heatmap-week">
                <For each={week}>
                  {(day) => (
                    <Show when={day} fallback={<span class="heatmap-cell empty" />}>
                      {(cell) => (
                        <span class="heatmap-cell-wrap">
                          <button
                            type="button"
                            class={`heatmap-cell l${level(cell().count, props.heat.max)}`}
                            classList={{ active: activeDate() === cell().date }}
                            title={`${cell().date}: ${cell().count} commit${cell().count === 1 ? "" : "s"} — hover for preview, click for details`}
                            aria-pressed={activeDate() === cell().date}
                            onMouseEnter={() => onCellEnter(cell().date, cell().count)}
                            onMouseLeave={() => onCellLeave(cell().date)}
                            onFocus={() => onCellEnter(cell().date, cell().count)}
                            onBlur={() => onCellLeave(cell().date)}
                            onClick={() => void openDay(cell().date, cell().count)}
                          />
                          <Show when={hoverDate() === cell().date && hoverLines().length}>
                            <span class="heatmap-hover" role="tooltip">
                              <For each={hoverLines()}>{(line) => <span>{line}</span>}</For>
                            </span>
                          </Show>
                        </span>
                      )}
                    </Show>
                  )}
                </For>
              </div>
            )}
          </For>
        </div>
      </div>
      <div class="heatmap-legend" aria-hidden="true">
        <span>Less</span>
        <span class="heatmap-cell l0" />
        <span class="heatmap-cell l1" />
        <span class="heatmap-cell l2" />
        <span class="heatmap-cell l3" />
        <span class="heatmap-cell l4" />
        <span>More</span>
      </div>
      <Show when={activeDate()}>
        {(date) => (
          <div class="heatmap-day">
            <div class="heatmap-day-head">
              <strong>{date()}</strong>
              <Show when={loadingDay()}>
                <span class="hint">Loading…</span>
              </Show>
              <button type="button" class="mini" onClick={() => { setActiveDate(null); setDayCommits([]); }}>
                Close
              </button>
            </div>
            <Show
              when={!loadingDay() && dayCommits().length === 0}
              fallback={
                <ul class="heatmap-day-list">
                  <For each={dayCommits()}>
                    {(commit) => (
                      <li>
                        <button type="button" onClick={() => void selectCommit(commit.hash)}>
                          <strong>{commit.subject || "(no subject)"}</strong>
                          <span>
                            {commit.short} · {commit.author}
                          </span>
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
              }
            >
              <p class="hint">No commits on this day (in the loaded range).</p>
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}
