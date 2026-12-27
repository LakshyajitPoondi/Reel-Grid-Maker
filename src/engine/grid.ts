import { formats, type Format, type Project } from "../project.ts";
export const densities = { Coarse: 15, Balanced: 45, Fine: 112, Ultra: 144 };
export function valid(rows: number, cols: number) {
  return (
    Number.isInteger(rows) &&
    Number.isInteger(cols) &&
    rows > 0 &&
    cols > 0 &&
    rows * cols <= 192
  );
}
export function dimensions(format: Format, count: number) {
  const [w, h] = formats[format];
  let best = Infinity,
    rows = 1,
    cols = 1;
  for (let r = 1; r <= 192; r++) {
    for (let c = 1; r * c <= 192; c++) {
      const score =
        Math.abs(Math.log((c * h) / (r * w))) +
        1.3 * Math.abs(Math.log((c * r) / count));
      if (score < best) {
        best = score;
        rows = r;
        cols = c;
      }
    }
  }
  return { rows, cols };
}
export function geometry(format: Format, g: Project["grid"]) {
  const { rows, cols, padding } = g;
  if (!valid(rows, cols)) throw RangeError("Expected 1–192 tiles");
  const [width, height] = formats[format];
  const availableW = ((width - 2 * padding) * g.width) / 100,
    availableH = ((height - 2 * padding) * g.height) / 100;
  const dx = Math.min(g.gapX, (availableW / cols) * 0.8),
    dy = Math.min(g.gapY, (availableH / rows) * 0.8);
  let w = (availableW - dx * (cols - 1)) / cols,
    h = (availableH - dy * (rows - 1)) / rows;
  if (g.square) w = h = Math.min(w, h);
  const left =
      padding +
      ((width - 2 * padding - cols * w - dx * (cols - 1)) * g.left) / 100,
    top =
      padding +
      ((height - 2 * padding - rows * h - dy * (rows - 1)) * g.top) / 100;
  return Array.from({ length: rows * cols }, (_, i) => ({
    x: left + (i % cols) * (w + dx),
    y: top + Math.floor(i / cols) * (h + dy),
    w,
    h,
  }));
}
