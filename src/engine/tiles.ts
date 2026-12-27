import { formats, type Photo, type Project } from "../project.ts";
import { geometry } from "./grid.ts";
import { paintPhoto, photoRect } from "./photo.ts";
import { labAt } from "./colour.ts";
import { mix, type Cut } from "./editorial.ts";

function ranks(v: number[]) {
  const sorted = v.slice().sort((a, b) => a - b);
  return v.map((x) =>
    v.length === 1
      ? 0.5
      : (sorted.indexOf(x) + sorted.lastIndexOf(x)) / (2 * (v.length - 1)),
  );
}
function distance(a: number[], b: number[]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
function neighbors(i: number, n: number, cols: number) {
  const ids = [];
  if (i >= cols) ids.push(i - cols);
  if (i + cols < n) ids.push(i + cols);
  if (i % cols) ids.push(i - 1);
  if (i % cols < cols - 1) ids.push(i + 1);
  return ids;
}
export function describe(colors: number[][], cols: number) {
  const luma = colors.map((c) => c[0]);
  const local = colors.map((c, i) => {
    const near = neighbors(i, colors.length, cols);
    return (
      near.reduce((sum, j) => sum + distance(c, colors[j]), 0) /
      Math.max(1, near.length)
    );
  });
  const smooth = luma.map((v, i) => {
    const near = neighbors(i, colors.length, cols);
    return (
      0.7 * v +
      (0.3 * near.reduce((s, j) => s + luma[j], 0)) / Math.max(1, near.length)
    );
  });
  const sorted = smooth.slice().sort((a, b) => a - b);
  const tail = Math.floor(sorted.length * 0.05);
  const spread = sorted[sorted.length - 1 - tail] - sorted[tail];
  const mean = luma.reduce((a, b) => a + b, 0) / luma.length;
  return {
    colors,
    luma,
    mean,
    spread,
    rank: ranks(smooth),
    edges: ranks(local),
    uniform: spread < 0.009 && Math.max(...local) < 0.022,
  };
}
export type Analysis = ReturnType<typeof describe>;
const cache = new WeakMap<Photo, { key: string; data: Analysis }>();
export function analyzePhoto(p: Project, photo: Photo) {
  if (photo.analysis) return photo.analysis;
  const { rows, cols, width, height, left, top, padding, square, gapX, gapY } =
    p.grid;
  const key = [
    p.format,
    p.fit,
    rows,
    cols,
    width,
    height,
    left,
    top,
    padding,
    square,
    gapX,
    gapY,
  ].join("/");
  const prior = cache.get(photo);
  if (prior?.key === key) return prior.data;
  const [w, h] = formats[p.format];
  const canvas = new OffscreenCanvas(
    Math.max(cols * 4, Math.round(w / 5)),
    Math.max(rows * 4, Math.round(h / 5)),
  );
  const ctx = canvas.getContext("2d", {
    alpha: false,
    willReadFrequently: true,
  })!;
  ctx.imageSmoothingQuality = "high";
  ctx.scale(canvas.width / w, canvas.height / h);
  paintPhoto(ctx, photo, photoRect(photo, w, h, p.fit));
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const colors = geometry(p.format, p.grid).map((t) => {
    const sum = [0, 0, 0];
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const ix = Math.floor(
          ((t.x + ((x + 0.5) * t.w) / 8) * canvas.width) / w,
        );
        const iy = Math.floor(
          ((t.y + ((y + 0.5) * t.h) / 8) * canvas.height) / h,
        );
        const lab = labAt(pixels, iy * canvas.width + ix);
        for (let k = 0; k < 3; k++) sum[k] += lab[k] / 64;
      }
    return sum;
  });
  const data = describe(colors, cols);
  cache.set(photo, { key, data });
  return data;
}
export function rankTiles(a: Analysis, b: Analysis, c: Cut, cols: number) {
  const delta = b.colors.map((v, i) => distance(v, a.colors[i]));
  const diff = ranks(delta);
  const mode =
    c.mode !== "Auto"
      ? c.mode
      : b.uniform
        ? "Random"
        : b.spread < 0.17
          ? "Adaptive"
          : Math.max(...delta) - Math.min(...delta) > 0.32 && c.seed % 3 === 0
            ? "Difference"
            : b.mean > a.mean
              ? "Bright First"
              : "Dark First";
  const bias =
    mode === "Bright First"
      ? c.mode === "Auto" || c.bias < 0.5
        ? 1
        : c.bias
      : mode === "Dark First"
        ? c.mode === "Auto" || c.bias > 0.5
          ? 0
          : c.bias
        : c.bias;
  const noise = (i: number) => mix(c.seed + i * 7919) / 4294967296;
  // A broad directional sweep broken up by a smooth, seeded value field.
  const angle = noise(-1) * 2 * Math.PI,
    rows = b.colors.length / cols;
  const field = ranks(
    b.colors.map((_, i) => {
      const x = i % cols,
        y = Math.floor(i / cols);
      const u = x / 3,
        v = y / 3,
        k = Math.floor(u) + Math.floor(v) * 256 + 1024;
      const row = (j: number) =>
        noise(j) * (1 - (u % 1)) + noise(j + 1) * (u % 1);
      return (
        row(k) * (1 - (v % 1)) +
        row(k + 256) * (v % 1) +
        (Math.cos(angle) * x) / cols +
        (Math.sin(angle) * y) / rows
      );
    }),
  );
  const scores = b.rank.map((r, i) => {
    const correlation = c.coherence * (1 - c.shuffle * 0.35);
    const spatial = correlation * field[i] + (1 - correlation) * noise(i);
    let image = bias > 0.5 ? r : 1 - r;
    let strength = Math.abs(2 * bias - 1);
    if (mode === "Difference") {
      image = diff[i];
      strength = 1;
    }
    if (mode === "Adaptive") {
      image = 0.77 * image + 0.23 * b.edges[i];
      strength = 0.35 + 0.65 * strength;
    }
    if (mode === "Random" || (b.uniform && mode !== "Difference")) strength = 0;
    const weight = strength * (1 - c.shuffle);
    return weight * image + (1 - weight) * spatial + 0.001 * noise(i);
  });
  const ids = scores.map((_, i) => i);
  const blended = scores.map((s, i) => {
    const near = neighbors(i, scores.length, cols);
    const mean =
      near.reduce((v, j) => v + scores[j], 0) / Math.max(1, near.length);
    return s + (mean - s) * c.coherence * (mode === "Adaptive" ? 0.53 : 0.25);
  });
  return { mode, ids: ids.sort((i, j) => blended[j] - blended[i]) };
}
