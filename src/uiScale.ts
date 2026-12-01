import { createSignal } from "solid-js";

/** Viewport chrome: dense laptops, roomy 1080p, wide 1440p+. */
export type UiFit = "dense" | "roomy" | "wide";

function computeFit(): UiFit {
  if (typeof window === "undefined") return "dense";
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w >= 2200 && h >= 1200) return "wide";
  if (w >= 1600 && h >= 860) return "roomy";
  return "dense";
}

const [uiFit, setUiFit] = createSignal<UiFit>(computeFit());

function applyFit() {
  const next = computeFit();
  setUiFit(next);
  document.documentElement.dataset.uiFit = next;
}

/** Keep CSS tokens and virtualized row heights in lockstep with the window. */
export function bindUiFit() {
  applyFit();
  window.addEventListener("resize", applyFit);
  return () => window.removeEventListener("resize", applyFit);
}

if (typeof document !== "undefined") {
  document.documentElement.dataset.uiFit = uiFit();
}

export { uiFit };

export function historyRowH(): number {
  const fit = uiFit();
  return fit === "wide" ? 42 : fit === "roomy" ? 40 : 36;
}

export function timelineRowH(): number {
  const fit = uiFit();
  return fit === "wide" ? 120 : fit === "roomy" ? 116 : 108;
}

export function defaultSidebarWidth(): number {
  const w = typeof window !== "undefined" ? window.innerWidth : 1600;
  return Math.round(Math.min(360, Math.max(260, w * 0.16)));
}

export function defaultContextWidth(): number {
  const w = typeof window !== "undefined" ? window.innerWidth : 1600;
  return Math.round(Math.min(480, Math.max(320, w * 0.2)));
}
