import type { Pattern } from "./patterns.ts";
export const speeds = {
  Slow: { duration: 2.2, hold: 1.6 },
  Normal: { duration: 1.5, hold: 1 },
  Fast: { duration: 0.75, hold: 0.5 },
};
export const motions = {
  "Auto mix": "Auto mix",
  "Horizontal wave": "Left to right",
  "Vertical wave": "Top to bottom",
  "Diagonal wave": "Top left ↘",
  Spiral: "Clockwise spiral",
  Ripple: "Outward ripple",
  Random: "Seeded random",
} as const;
const mix: Pattern[] = [
  "Top left ↘",
  "Outward ripple",
  "Left to right",
  "Clockwise spiral",
  "Bottom to top",
  "Seeded random",
  "Top right ↙",
  "Inward ripple",
];
export function transition(
  pattern: Pattern | "Auto mix",
  index: number,
): Pattern {
  return pattern === "Auto mix" ? mix[index % mix.length] : pattern;
}
export const levels = { None: 0, Light: 0.065, Medium: 0.13, Heavy: 0.22 };
export function fits(existing: number, incoming: number) {
  return incoming > 0 && existing + incoming <= 20;
}
export function move<T>(items: T[], from: number, to: number) {
  const result = items.slice();
  result.splice(to, 0, ...result.splice(from, 1));
  return result;
}
export function shuffle<T>(items: T[]) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
