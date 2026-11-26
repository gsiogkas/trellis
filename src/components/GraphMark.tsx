import { For } from "solid-js";
import type { GraphRow } from "../types";

const COLORS = ["#3fbf7f", "#e0b15a", "#7eb6ff", "#d59bff", "#f07178", "#5ec8c5", "#d6c85a", "#9aa6b2"];

export function GraphMark(props: { row: GraphRow }) {
  const laneWidth = 14;
  const height = 36;
  const mid = 18;
  const x = (lane: number) => 8 + lane * laneWidth + laneWidth / 2;
  const color = (index: number) => COLORS[index % COLORS.length];
  const width = () => 8 + Math.max(props.row.columns, 1) * laneWidth + 6;
  return (
    <svg class="graph" width={width()} height={height} aria-hidden="true">
      <For each={props.row.top}>
        {(entry, index) =>
          entry == null ? null : (
            <line x1={x(index())} y1={0} x2={x(index())} y2={mid} stroke={color(entry)} stroke-width="1.6" />
          )
        }
      </For>
      <For each={props.row.bottom}>
        {(entry, index) =>
          entry == null ? null : (
            <line x1={x(index())} y1={mid} x2={x(index())} y2={height} stroke={color(entry)} stroke-width="1.6" />
          )
        }
      </For>
      <For each={props.row.forks}>
        {(fork) => (
          <path
            d={`M ${x(fork.from)} ${mid} C ${x(fork.from)} ${mid + 10}, ${x(fork.to)} ${mid + 8}, ${x(fork.to)} ${height}`}
            fill="none"
            stroke={color(fork.color)}
            stroke-width="1.6"
          />
        )}
      </For>
      <circle cx={x(props.row.lane)} cy={mid} r="4" fill={color(props.row.color)} />
    </svg>
  );
}
