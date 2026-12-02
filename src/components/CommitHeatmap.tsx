import { createMemo, For, Show } from "solid-js";
import type { CommitHeatmap } from "../types";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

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

export function CommitHeatmapView(props: { heat: CommitHeatmap }) {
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

  return (
    <div class="heatmap">
      <div class="heatmap-head">
        <strong>Commit activity</strong>
        <span class="hint">
          {props.heat.from.slice(0, 10)} → {props.heat.to.slice(0, 10)}
        </span>
      </div>
      <div class="heatmap-body">
        <div class="heatmap-dows" aria-hidden="true">
          <For each={WEEKDAYS}>{(d) => <span>{d[0]}</span>}</For>
        </div>
        <div class="heatmap-grid" role="img" aria-label="Commit activity heatmap">
          <For each={weeks()}>
            {(week) => (
              <div class="heatmap-week">
                <For each={week}>
                  {(day) => (
                    <Show
                      when={day}
                      fallback={<span class="heatmap-cell empty" />}
                    >
                      {(cell) => (
                        <span
                          class={`heatmap-cell l${level(cell().count, props.heat.max)}`}
                          title={`${cell().date}: ${cell().count} commit${cell().count === 1 ? "" : "s"}`}
                        />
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
    </div>
  );
}
