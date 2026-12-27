import type { Project, Animation } from "../project.ts";
import { sequence } from "./patterns.ts";
import { transition } from "./quick.ts";

export function complete(groups: number[][], count: number) {
  const seen = new Set<number>(),
    out: number[][] = [];
  for (const g of groups) {
    const next: number[] = [];
    for (const id of g)
      if (Number.isInteger(id) && id >= 0 && id < count && !seen.has(id)) {
        seen.add(id);
        next.push(id);
      }
    if (next.length) out.push(next);
  }
  for (let i = 0; i < count; i++) if (!seen.has(i)) out.push([i]);
  return out;
}
export function resolve(p: Project, i: number) {
  const o = p.overrides[i],
    pattern = o?.pattern ?? p.pattern;
  return {
    pattern: pattern === "Custom" ? pattern : transition(pattern, i),
    animation: { ...p.animation, ...o?.animation },
    timing: { ...p.timing, ...o?.timing },
  };
}
export function order(p: Project, i: number) {
  const { pattern, animation } = resolve(p, i),
    { rows, cols } = p.grid;
  const groups =
    pattern === "Custom"
      ? complete(p.custom, rows * cols)
      : sequence(rows, cols, pattern, p.seed);
  return animation.reverse ? groups.reverse() : groups;
}
export function progress(
  age: number,
  duration: number,
  ease: Animation["ease"],
) {
  const x = age < 0 ? 0 : duration ? Math.min(1, age / duration) : 1;
  return ease === "Ease in"
    ? x * x
    : ease === "Ease out"
      ? x * (2 - x)
      : ease === "Ease in-out"
        ? x * x * (3 - 2 * x)
        : x;
}
