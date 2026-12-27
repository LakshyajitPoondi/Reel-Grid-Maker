import { formats } from "./project.ts";
import { valid } from "./engine/grid.ts";
import { create } from "zustand";
import type { Project } from "./project.ts";
import { dimensions, densities } from "./engine/grid.ts";
export const useProject = create<Project>(() => ({
  photos: [],
  format: "9:16",
  fit: "Cover",
  grid: {
    ...dimensions("9:16", densities.Balanced),
    width: 100,
    height: 100,
    left: 50,
    top: 50,
    radius: 0,
    gapColor: "#000000",
    background: "#000000",
    visible: true,
    border: 0,
    borderColor: "#ffffff",
    square: false,
    gapX: 0,
    gapY: 0,
    padding: 0,
    lines: true,
    color: "#ffffff",
    opacity: 0.42,
    thickness: 2,
  },
  pattern: "Auto mix",
  density: "Balanced",
  speed: "Normal",
  grain: { intensity: 0, size: 2, mono: true, animated: true },
  seed: 42,
  animation: {
    effect: "Hard cut",
    ease: "Linear",
    length: 0.18,
    reverse: false,
    backward: false,
    size: 0,
    delay: 0,
  },
  custom: [],
  overrides: {},
  output: {
    width: 1080,
    height: 1920,
    fps: 30,
    start: 0,
    end: null,
    audio: true,
    quality: "High",
  },
  timing: {
    mode: "Fixed",
    duration: 1.5,
    hold: 1,
    bpm: 120,
    beats: 4,
    byTiles: false,
    tiles: 8,
    loop: true,
    subdivision: 1,
    fade: false,
  },
}));

const past: Project[] = [],
  future: Project[] = [];
export const useHistory = create(() => ({ undo: false, redo: false }));
function refresh() {
  useHistory.setState({ undo: !!past.length, redo: !!future.length });
}
let grouping = false,
  recorded = false;
if (typeof window !== "undefined") {
  window.addEventListener(
    "pointerdown",
    (e) => {
      grouping = true;
      recorded = false;
    },
    true,
  );
  for (const name of ["pointerup", "pointercancel", "blur"])
    window.addEventListener(name, () => {
      grouping = false;
    });
}
function travel(from: Project[], to: Project[]) {
  const state = from.pop();
  if (!state) return;
  const p = useProject.getState();
  to.push(p);
  const same = state.audio?.id === p.audio?.id;
  const audio =
    same && state.audio && p.audio
      ? { ...state.audio, peaks: p.audio.peaks, detected: p.audio.detected }
      : p.audio;
  const timing = same ? state.timing : p.timing;
  useProject.setState({ ...state, audio, timing }, true);
  refresh();
}
export const undo = () => travel(past, future),
  redo = () => travel(future, past);
export function update(
  input: Partial<Project> | ((p: Project) => Partial<Project>),
) {
  const p = useProject.getState(),
    patch = typeof input === "function" ? input(p) : input;
  if (patch === p) return;
  const next = { ...p, ...patch };
  if (!valid(next.grid.rows, next.grid.cols)) return;
  if (
    (p.grid.rows !== next.grid.rows || p.grid.cols !== next.grid.cols) &&
    !patch.custom
  ) {
    next.custom = [];
    if (next.pattern === "Custom") next.pattern = "Auto mix";
    next.overrides = Object.fromEntries(
      Object.entries(next.overrides).map(([k, o]) => [
        k,
        o.pattern === "Custom" ? { ...o, pattern: undefined } : o,
      ]),
    );
  }
  if (next.format !== p.format) {
    const [width, height] = formats[next.format];
    next.output = { ...next.output, width, height };
  }

  if (!(grouping && recorded)) {
    past.push(p);
    if (past.length > 60) past.shift();
    // Bound retained preview bitmaps even after repeated 20-photo imports.
    const retained = new Set(next.photos.map((photo) => photo.bitmap));
    for (let i = past.length - 1; i >= 0; i--) {
      for (const photo of past[i].photos) retained.add(photo.bitmap);
      if (retained.size > 40) {
        past.splice(0, i + 1);
        break;
      }
    }
    recorded = true;
  }
  future.length = 0;
  useProject.setState(next, true);
  refresh();
}
