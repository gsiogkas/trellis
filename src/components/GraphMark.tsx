import { For, Show } from "solid-js";
import type { GraphRow } from "../types";

const COLORS = ["#3fbf7f", "#e0b15a", "#7eb6ff", "#d59bff", "#f07178", "#5ec8c5", "#d6c85a", "#9aa6b2"];

/** `columns`: width shared by every row on screen, so pages laid out separately line up. */
export function GraphMark(props: { row: GraphRow; muted?: boolean; columns?: number }) {
  const laneWidth = 14;
  const height = 36;
  const mid = 18;
  const columns = () => Math.max(props.columns ?? 0, props.row.columns || 1, props.row.lane + 1, 1);
  const x = (lane: number) => 8 + lane * laneWidth + laneWidth / 2;
  const color = (index: number) => COLORS[Math.abs(index) % COLORS.length];
  const width = () => 8 + columns() * laneWidth + 6;
  const opacity = () => (props.muted ? 0.45 : 1);

  return (
    <svg
      class="graph"
      width={width()}
      height={height}
      viewBox={`0 0 ${width()} ${height}`}
      aria-hidden="true"
      style={{ opacity: String(opacity()), "flex-shrink": "0" }}
    >
      <For each={pad(props.row.top, columns())}>
        {(entry, index) => (
          <Show when={entry != null}>
            <line
              x1={x(index())}
              y1={0}
              x2={x(index())}
              y2={mid}
              stroke={color(entry as number)}
              stroke-width="2"
              stroke-linecap="round"
            />
          </Show>
        )}
      </For>
      <For each={pad(props.row.bottom, columns())}>
        {(entry, index) => (
          <Show when={entry != null}>
            <line
              x1={x(index())}
              y1={mid}
              x2={x(index())}
              y2={height}
              stroke={color(entry as number)}
              stroke-width="2"
              stroke-linecap="round"
            />
          </Show>
        )}
      </For>
      <For each={props.row.forks ?? []}>
        {(fork) => (
          <path
            d={`M ${x(fork.from)} ${mid} C ${x(fork.from)} ${mid + 12}, ${x(fork.to)} ${mid + 10}, ${x(fork.to)} ${height}`}
            fill="none"
            stroke={color(fork.color)}
            stroke-width="2"
            stroke-linecap="round"
          />
        )}
      </For>
      <circle
        cx={x(props.row.lane)}
        cy={mid}
        r="4.5"
        fill={color(props.row.color)}
        stroke="var(--bg)"
        stroke-width="1.5"
      />
    </svg>
  );
}

function pad(values: Array<number | null> | undefined, columns: number): Array<number | null> {
  const next = [...(values ?? [])];
  while (next.length < columns) next.push(null);
  return next.slice(0, columns);
}
