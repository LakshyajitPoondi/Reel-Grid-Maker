import { useProject } from "./store.ts";
import { valid } from "./engine/grid.ts";
import { patterns } from "./engine/patterns.ts";
import type { Project } from "./project.ts";
export function configuration({
  engine,
  format,
  grid,
  density,
  pattern,
  animation,
  custom,
  overrides,
  seed,
  timing,
  speed,
  grain,
}: Project) {
  return {
    engine,
    format,
    grid,
    density,
    pattern,
    animation,
    custom,
    overrides,
    seed,
    timing,
    speed,
    grain,
  };
}
export function restore(json: string) {
  const p: ReturnType<typeof configuration> = JSON.parse(json);
  if (
    !valid(p.grid.rows, p.grid.cols) ||
    !["Custom", "Auto mix", ...patterns].includes(p.pattern) ||
    !p.animation ||
    !p.timing ||
    !p.grain ||
    !p.overrides ||
    !Array.isArray(p.custom)
  )
    throw Error("Invalid preset");
  return configuration(p as Project);
}
const { grid, animation, timing, grain } = useProject.getInitialState();
export const stocks: Record<string, Project["grain"]> = {
  Clean: grain,
  "Fine 35mm": { ...grain, intensity: 0.065, size: 1 },
  Medium: { ...grain, intensity: 0.13 },
  "Coarse 16mm": { ...grain, intensity: 0.22, size: 4 },
};
export const presets: Record<string, (p: Project) => Partial<Project>> = {
  "Classic wave": () => ({
    engine: undefined,
    pattern: "Left to right",
    animation,
    overrides: {},
  }),
  "Dense cinematic": () => ({
    grid: { ...grid, rows: 16, cols: 10, opacity: 0.23 },
    grain: stocks["Fine 35mm"],
  }),
  "Slow spiral": () => ({
    engine: undefined,
    pattern: "Clockwise spiral",
    animation,
    timing: { ...timing, duration: 4 },
    overrides: {},
  }),
  "Fast diagonal": () => ({
    engine: undefined,
    pattern: "Top left ↘",
    animation,
    timing: { ...timing, duration: 0.6, hold: 0.4 },
    overrides: {},
  }),
  "Minimal grid": (p) => ({
    grid: { ...p.grid, lines: false, border: 0, gapX: 0, gapY: 0, radius: 0 },
  }),
  "Fine film grain": () => ({ grain: stocks["Fine 35mm"] }),
  "High-density ripple": () => ({
    grid: { ...grid, rows: 16, cols: 12 },
    engine: undefined,
    pattern: "Outward ripple",
    animation,
    overrides: {},
  }),
};
