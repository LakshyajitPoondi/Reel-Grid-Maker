import { formats, type Format } from "../project.ts";

import type { Memory } from "./media.ts";
import { beatMap } from "../engine/timing.ts";
export const modes = [
  "Forward flight",
  "Reverse flight",
  "Gentle drift",
  "Cinematic push-in",
] as const;
export const entrances = [
  "Hard pop",
  "Fade",
  "Scale reveal",
] as const;
export const initial = {
  startZ: 0,
  endZ: 14,
  acceleration: 1,
  spread: 1,
  spacingZ: 1,
  distribution: 1,
  maxVisible: 40,
  exclusion: 2.1,
  overlap: 1,
  exit: "Fade",
  font: "Geist",
  titleX: 0.5,
  titleY: 0.5,
  titleIn: 0.15,
  titleOut: 0.22,
  framed: false,
  fps: 30,
  grain: { intensity: 0, size: 1.4, seed: 73, animated: true, mono: true },
  vignette: 0,
  photos: [] as Memory[],
  hero: undefined as Memory | undefined,
  format: "16:9" as Format,
  mode: modes[0] as (typeof modes)[number],
  speed: 1,
  fov: 55,
  depth: 18,
  driftX: 0.32,
  driftY: 0.18,
  easing: 0.65,
  seed: 2026,
  density: 100,
  size: 1,
  variation: 0.25,
  rotation: 5,
  landscape: false,
  radius: 1,
  border: false,
  borderOpacity: 0.55,
  opacity: 1,
  shadow: true,
  crop: "Cover" as "Cover" | "Contain",
  x: 0.5,
  y: 0.78,
  zoom: 1,
  brightness: 1,
  dim: 0.36,
  blur: 0,
  push: 0.08,
  entrance: entrances[1] as (typeof entrances)[number],
  reveal: 0.38,
  interval: 0.09,
  title: "2026",
  subtitle: "",
  visible: true,
  fontSize: 15,
  weight: 600,
  spacing: -0.04,
  color: "#ffffff",
  textOpacity: 0.96,
  duration: 14,
  loop: false,
  region: false,
  regionStart: 0,
  regionEnd: 14,
  audio: undefined as import("../engine/audio.ts").Track | undefined,
  sound: undefined as import("../engine/audio.ts").Sound | undefined,
  heroSound: undefined as import("../engine/audio.ts").Sound | undefined,
  bpm: 120,
  offset: 0,
  sync: "Auto",
  tempo: 1,
  spawnRate: 4,
  batch: 1,
  flashes: false,
  build: 1.5,
  flight: 3.5,
  drop: 9.5,
  end: 13,
  montage: true,
  // Keep vertical and square memories in the flight, out of the slideshow.
  wideOnly: true,
  transition: "Hard cut",
  cuts: 2,
  cutSeconds: 0.25,
  accent: "Hard cut",
  layout: "Full frame",
  order: "Shuffle",
  selection: [] as number[],
  bigTitle: true,
  characters: false,
  outro: "2027",
  ending: "Year title",
  last: 1,
};
export type YearRecapProject = typeof initial;
type Vector = { x: number; y: number; z: number };
export interface Camera {
  position: Vector;
  roll: number;
  fov: number;
  near: number;
  far: number;
}
export interface MemoryPlane {
  mediaId: number;
  position: Vector;
  roll: number;
  width: number;
  height: number;
  spawnTime: number;
  revealDuration: number;
}
export const clamp = (n: number) => Math.min(1, Math.max(0, n));
export function smooth(n: number) {
  const u = clamp(n);
  return u * u * (3 - 2 * u);
}
// Files carry their shape as `aspect`. Extreme panoramas and tall screenshots
// are trimmed so a card never turns into a sliver.
export const aspectOf = (m: Memory) =>
  m.aspect ?? (m.bitmap ? m.bitmap.width / m.bitmap.height : 1);
export const cardAspect = (m: Memory) =>
  Math.min(2.4, Math.max(0.45, aspectOf(m)));
export const isWide = (m: Memory) => aspectOf(m) > 1;
// Indexes of the memories that may fill the frame after the flight.
export function slideshow(p: YearRecapProject) {
  const all = p.photos.map((_, i) => i);
  return p.wideOnly ? all.filter((i) => isWide(p.photos[i])) : all;
}
// With nothing to show, the flight runs on to the ending instead.
export const hasMontage = (p: YearRecapProject) =>
  p.montage &&
  (!p.wideOnly || !p.photos.length || p.photos.some(isWide));
// The held memory fills the frame too, so step on to the next one allowed.
export function held(p: YearRecapProject) {
  const ids = slideshow(p),
    last = Math.min(p.last, p.photos.length) - 1;
  return ids.find((i) => i >= last) ?? ids.at(-1);
}
// Density thins out the memories that return in the slideshow. Vertical ones
// have no other place to appear, so they always fly.
export function flying(p: YearRecapProject) {
  const wide = slideshow(p),
    count = Math.ceil((wide.length * p.density) / 100);
  if (wide.length === p.photos.length) return wide.slice(0, count);
  const kept = new Set(
    Array.from(
      { length: count },
      (_, i) => wide[Math.floor((i * wide.length) / count)],
    ),
  );
  return p.photos
    .map((_, i) => i)
    .filter((i) => !isWide(p.photos[i]) || kept.has(i));
}
// Spread both shapes evenly through the order, keeping each one's sequence.
export function mixShapes(photos: Memory[]) {
  const place = (items: Memory[]) =>
    items.map((m, i) => ({ m, at: (i + 0.5) / items.length }));
  return [
    ...place(photos.filter(isWide)),
    ...place(photos.filter((m) => !isWide(m))),
  ]
    .sort((a, b) => a.at - b.at)
    .map((v) => v.m);
}
function travel(p: YearRecapProject) {
  return p.mode === "Gentle drift"
    ? 0
    : (p.endZ - p.startZ) *
        p.speed *
        (p.mode === "Cinematic push-in" ? 1.15 : 1);
}
export function cameraAt(p: YearRecapProject, time: number): Camera {
  const montage = hasMontage(p);
  const raw = (time - p.flight) / ((montage ? p.drop : p.end) - p.flight);
  // Leave rest gradually. The first 15% of the flight ramps up the speed.
  const ramp = 0.15,
    n = clamp(raw);
  const u =
    (n < ramp ? (n * n) / (2 * ramp) : n - ramp / 2) / (1 - ramp / 2);
  const v = u ** p.acceleration;
  // Coast through the cut so cards dissolving into the montage keep moving.
  const coast =
    montage && raw > 1
      ? ((raw - 1) * p.acceleration * (1 - p.easing)) / (1 - ramp / 2)
      : 0;
  const progress = v + (smooth(v) - v) * p.easing + coast;
  const drift = p.mode === "Gentle drift",
    push = p.mode === "Cinematic push-in";
  const phase = progress * Math.PI * p.speed;
  const strength = drift ? 2.5 : push ? 0.25 : 1;
  return {
    position: {
      x: p.driftX * strength * Math.sin(phase * 1.45),
      y: p.driftY * strength * Math.sin(phase * 2),
      z:
        p.startZ +
        travel(p) * (p.mode === "Reverse flight" ? 1 - progress : progress),
    },
    roll: 0,
    fov: p.fov,
    near: 0.35,
    far: p.depth,
  };
}

// Planes remain parallel to the image sensor. Roll preserves constant depth
// across the quad, so a single projective scale is exact, even at the edges.
export function project(
  plane: MemoryPlane,
  camera: Camera,
  w: number,
  h: number,
) {
  const dx = plane.position.x - camera.position.x,
    dy = plane.position.y - camera.position.y;
  const depth = plane.position.z - camera.position.z;
  if (depth <= camera.near || depth >= camera.far) return;
  const focal = Math.min(w, h) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  const scale = focal / depth,
    c = Math.cos(camera.roll),
    s = Math.sin(camera.roll);
  const x = w / 2 + (dx * c + dy * s) * scale,
    y = h / 2 + (dy * c - dx * s) * scale;
  const angle = plane.roll - camera.roll,
    width = plane.width * scale,
    height = plane.height * scale;
  const a = Math.abs(Math.cos(angle)),
    b = Math.abs(Math.sin(angle));
  const rx = (a * width + b * height) / 2,
    ry = (b * width + a * height) / 2;
  if (x + rx <= 0 || x - rx >= w || y + ry <= 0 || y - ry >= h) return;
  return { x, y, width, height, angle, depth };
}

export function arrange(p: YearRecapProject) {
  const [w, h] = formats[p.format],
    short = Math.min(w, h);
  let state = p.seed;
  const rand = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const ids = flying(p),
    count = ids.length;
  const planes: MemoryPlane[] = [];
  // Stratified depth with a low-discrepancy angular sequence. Spread each
  // successive shell around the optical axis, adapting to the sensor shape.
  const spawn = spawner(p);
  const start = rand() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const aspect = p.landscape ? 16 / 9 : cardAspect(p.photos[ids[i]]);
    const layer = (i + rand() * 0.65) / count;
    const z =
      6 +
      layer ** p.distribution *
        p.spacingZ *
        (travel(p) + Math.min(8, p.depth - 8));
    const angle = start + i * 2.399963 + (rand() - 0.5) * 0.32 * p.spread;
    const radius = p.exclusion + rand() * 1.05 * p.spread + layer * 0.85;
    const size =
      2.45 *
      Math.min(1, Math.sqrt((22 * p.overlap) / count)) *
      p.size *
      (1 + (rand() * 2 - 1) * p.variation);
    const width = size * Math.min(1, Math.sqrt(aspect / 1.45)),
      height = width / aspect;
    const fit = Math.min(1, (size * 0.96) / height);
    planes.push({
      mediaId: ids[i],
      position: {
        x: (Math.cos(angle) * radius * w) / short,
        y: (Math.sin(angle) * radius * h) / short,
        z,
      },
      width: width * fit,
      height: height * fit,
      roll: ((rand() * 2 - 1) * p.rotation * Math.PI) / 180,
      spawnTime: spawn(p.mode === "Reverse flight" ? count - i - 1 : i),
      revealDuration: p.reveal,
    });
  }
  return planes;
}
export function music(p: YearRecapProject) {
  const auto =
    p.sync === "Auto" &&
    !!p.audio?.detected &&
    p.audio.detected.confidence >= 0.58;
  const a = {
    start: 0,
    duration: p.duration,
    end: p.duration,
    id: 0,
    name: "",
    volume: 1,
    muted: true,
    ...p.audio,
    auto,
    offset: p.offset,
  };
  const map = beatMap(auto ? a.detected!.bpm : p.bpm, a);
  const at = (n: number) => map.at(n / p.tempo);
  function ceiling(t: number) {
    let n = Math.ceil(map.ceiling(t) * p.tempo);
    while (at(n - 1) >= t - 1e-8) n--;
    return n;
  }
  function nearest(t: number) {
    const n = ceiling(t);
    return at(n) - t < t - at(n - 1) ? at(n) : at(n - 1);
  }
  return { at, ceiling, nearest };
}
export function spawner(p: YearRecapProject) {
  const m = music(p),
    first = m.ceiling(p.build);
  return (i: number) => {
    const group = Math.floor(i / p.batch);
    return p.sync === "Seconds"
      ? p.build + group * p.interval
      : m.at(first + group / p.spawnRate);
  };
}
export function phase(p: YearRecapProject, t: number) {
  return t < p.build
    ? "Opening"
    : t < p.flight
      ? "Buildup"
      : t >= p.end
        ? "Ending"
        : hasMontage(p) && t >= p.drop
          ? "Montage"
          : "Flight";
}
export function montagePlan(p: YearRecapProject) {
  const plan: { time: number; ids: number[] }[] = [];
  const all = slideshow(p);
  if (!p.montage || !all.length) return plan;
  const selected = p.selection
    .map((id) => p.photos.findIndex((v) => v.id === id))
    .filter((i) => all.includes(i));
  const order =
    p.order === "Subset"
      ? [...new Set(selected)]
      : p.order === "Custom"
        ? [...selected, ...all.filter((i) => !selected.includes(i))]
        : [...all];
  if (!order.length) order.push(...all);
  let seed = p.seed;
  if (p.order === "Shuffle")
    for (let i = order.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((seed / 4294967296) * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  const m = music(p),
    first = m.ceiling(p.drop);
  let cursor = 0;
  function cut(time: number) {
    const n = plan.length;
    const count =
      !n && p.transition === "Camera through memory"
        ? 1
        : p.layout === "Auto Mix"
          ? [1, 2, 1, 3][n % 4]
          : p.layout === "Two panels"
            ? 2
            : p.layout === "Three panels"
              ? 3
              : 1;
    plan.push({
      time,
      ids: Array.from(
        { length: Math.min(count, order.length) },
        () => order[cursor++ % order.length],
      ),
    });
  }
  cut(p.drop);
  const start =
    Math.abs(m.at(first) - p.drop) < 1e-7
      ? first
      : first -
        1 +
        Math.floor(
          ((p.drop - m.at(first - 1)) / (m.at(first) - m.at(first - 1))) *
            p.cuts +
            1e-7,
        ) /
          p.cuts;
  for (let i = 1; i < 8192; i++) {
    const time =
      p.sync === "Seconds"
        ? p.drop + i * p.cutSeconds
        : m.at(start + i / p.cuts);
    if (time >= p.end) break;
    // Avoid a single-frame first or last shot when the drop falls between beats.
    if (!p.flashes && p.accent === "Crossfade" &&
        (time - plan[plan.length - 1].time < 0.36 || p.end - time < 0.36)) continue;
    if (time > p.drop + 0.0001) cut(time);
  }
  return plan;
}
