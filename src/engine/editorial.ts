import type { Project } from "../project.ts";
export const modes = [
  "Adaptive",
  "Bright First",
  "Dark First",
  "Random",
  "Difference",
  "Auto",
] as const;
export function revealMode(mode: (typeof modes)[number]) {
  return {
    mode,
    bias:
      mode === "Dark First"
        ? 0
        : mode === "Bright First"
          ? 1
          : mode === "Random"
            ? 0.5
            : 0.72,
  };
}
export type Reveal = {
  mode: (typeof modes)[number];
  bias: number;
  steps: number;
  shuffle: number;
  coherence: number;
  peak: number;
  final: number;
  flip: number;
  ratio: number;
  seconds: number;
  distribution: number;
  sync: number;
};
export type Cut = Reveal & {
  from: number;
  to: number;
  seed: number;
  locked: boolean;
};
const analog: Reveal = {
  mode: "Adaptive",
  bias: 0.72,
  steps: 5,
  shuffle: 0.22,
  coherence: 0.82,
  peak: 0.555,
  final: 0.2,
  flip: 4,
  ratio: 0.8,
  seconds: 0,
  distribution: 0,
  sync: 0,
};
export const styles = {
  "Analog Editorial": analog,
  "Dramatic Contrast": {
    ...analog,
    mode: "Bright First",
    bias: 1,
    shuffle: 0.08,
    coherence: 0.9,
    final: 0.32,
  },
  Rhythmic: {
    ...analog,
    mode: "Auto",
    shuffle: 0.47,
    coherence: 0.58,
    flip: 2,
    sync: 4,
    final: 0.28,
  },
  Minimal: { ...analog, steps: 3, shuffle: 0.06, coherence: 0.98, ratio: 0.65 },
} satisfies Record<string, Reveal>;
export type Style = keyof typeof styles;
export type Engine = {
  style: Style;
  global: Reveal;
  cuts: Record<string, Cut>;
  vary: boolean;
};
export function pair(p: Project, i: number) {
  const j = (i + 1) % p.photos.length,
    from = p.photos[i]?.id ?? i,
    to = p.photos[j]?.id ?? j;
  return { from, to, key: from + "-" + to };
}
export function mix(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}
export function cut(p: Project, i: number, reset = false): Cut {
  const { from, to, key } = pair(p, i),
    e = p.engine!;
  if (!reset && e.cuts[key]) return e.cuts[key];
  const v = reset ? styles[e.style] : e.global;
  const seed = mix(p.seed + from * 12347 + to * 719) % 1000000;
  const dark = (reset || e.vary) && e.style === "Dramatic Contrast" && i % 2;
  return {
    ...v,
    from,
    to,
    seed,
    locked: false,
    ...(dark ? { mode: "Dark First", bias: 0 } : {}),
    steps:
      (reset || e.vary) && v.steps === 5 && (seed % 3 === 0 || i % 4 === 2)
        ? 3
        : v.steps,
  };
}
export function revise(
  p: Project,
  index: number,
  patch: Partial<Cut> | "reset" | "regenerate" | "global",
) {
  const e = p.engine!,
    cuts = { ...e.cuts };
  const global =
    index < 0 && typeof patch === "object"
      ? { ...e.global, ...patch }
      : e.global;
  const vary =
    index < 0 &&
    typeof patch === "object" &&
    ("mode" in patch || "steps" in patch)
      ? false
      : e.vary;
  p.photos.forEach((_, i) => {
    if (index >= 0 && index !== i) return;
    const c = cut(p, i),
      key = pair(p, i).key;
    if (c.locked && (typeof patch !== "object" || patch.locked !== false))
      return;
    if (patch === "global") {
      delete cuts[key];
      return;
    }
    if (patch === "reset") cuts[key] = cut(p, i, true);
    else if (patch === "regenerate")
      cuts[key] = {
        ...c,
        seed: (c.seed + 1 + (mix(c.seed + 1) % 999999)) % 1000000,
      };
    else if (index >= 0 || cuts[key]) cuts[key] = { ...c, ...patch };
  });
  return { engine: { ...e, cuts, global, vary } };
}
export function autoGrid(format: Project["format"]) {
  const [cols, rows] = {
    "4:3": [16, 12],
    "3:4": [12, 16],
    "4:5": [12, 15],
    "16:9": [16, 9],
    "9:16": [9, 16],
    "3:2": [15, 10],
    "2:3": [10, 15],
    "1:1": [12, 12],
  }[format];
  return { cols, rows };
}
export function creative(p: Project, style: Style): Partial<Project> {
  const cuts = Object.fromEntries(
    Object.entries(p.engine?.cuts ?? {}).filter(([, c]) => c.locked),
  );
  return {
    engine: { style, global: styles[style], cuts, vary: true },
    speed: "Normal",
    timing: {
      ...p.timing,
      mode: "BPM",
      beats: 2,
      byTiles: false,
      duration: 1.5,
    },
    grid: {
      ...p.grid,
      ...autoGrid(p.format),
      lines: true,
      color: "#191919",
      opacity: style === "Minimal" ? 0.12 : 0.25,
      thickness: style === "Dramatic Contrast" ? 2 : 1,
    },
  };
}
