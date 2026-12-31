import type { Request } from "./frames.ts";
type Still = {
  master?: ImageBitmap;
  owned: boolean;
  edge: number;
  levels: Map<number, OffscreenCanvas>;
  used: number;
};
const steps = [256, 512, 768, 1024, 1536, 2048, 3072, 4096];
const bytes = (v: { width: number; height: number }) => v.width * v.height * 4;
// Photos stay resident as canvases for the whole export. The renderer borrows
// them, and nothing is released while a frame that uses it is being drawn.
export class Stills {
  private items = new Map<File | ImageBitmap, Still>();
  private frame = 0;
  // `base` is a decode size that covers a typical floating card, so most
  // photos are read from disk only once.
  constructor(
    private base: number,
    private budget = 480 * 1024 ** 2,
  ) {}
  async get(r: Request) {
    const { file, bitmap } = r.media;
    const key = file ?? bitmap;
    const w = r.media.width ?? bitmap.width,
      h = r.media.height ?? bitmap.height,
      full = Math.max(w, h);
    const edge = Math.min(
      full,
      steps.find((n) => n >= r.edge) ?? steps[steps.length - 1],
    );
    let item = this.items.get(key);
    if (!item) {
      item = file
        ? { owned: true, edge: 0, levels: new Map(), used: 0 }
        : {
            master: bitmap,
            owned: false,
            edge: full,
            levels: new Map(),
            used: 0,
          };
      this.items.set(key, item);
    }
    item.used = this.frame;
    let level = item.levels.get(edge);
    if (level) return level;
    const at = (n: number) => ({
      resizeWidth: Math.max(1, Math.round((w * n) / full)),
      resizeHeight: Math.max(1, Math.round((h * n) / full)),
      resizeQuality: "high" as const,
    });
    if (!item.master || item.edge < edge) {
      const next = Math.min(full, Math.max(edge, this.base));
      const master = await createImageBitmap(file!, at(next));
      if (item.owned) item.master?.close();
      item.master = master;
      item.edge = next;
    }
    const source =
      item.edge === edge
        ? item.master
        : await createImageBitmap(item.master, at(edge));
    try {
      level = upload(source);
    } finally {
      if (source !== item.master) source.close();
    }
    item.levels.set(edge, level);
    return level;
  }
  // Call once the frame has been handed to the encoder.
  sweep() {
    let total = 0;
    for (const item of this.items.values()) total += this.size(item);
    if (total > this.budget)
      for (const [key, item] of [...this.items].sort(
        (a, b) => a[1].used - b[1].used,
      )) {
        if (total <= this.budget || item.used >= this.frame) break;
        total -= this.size(item);
        this.drop(item);
        this.items.delete(key);
      }
    this.frame++;
  }
  private size(item: Still) {
    let n = item.owned && item.master ? bytes(item.master) : 0;
    for (const level of item.levels.values()) n += bytes(level);
    return n;
  }
  private drop(item: Still) {
    if (item.owned) item.master?.close();
    for (const level of item.levels.values()) level.width = level.height = 1;
  }
  dispose() {
    for (const item of this.items.values()) this.drop(item);
    this.items.clear();
  }
}
// Reading back a few pixels forces the upload to finish and proves that the
// photo arrived. Fully transparent samples mean it did not, so try again.
function upload(source: ImageBitmap) {
  const { width, height } = source;
  let canvas!: OffscreenCanvas;
  for (let attempt = 0; attempt < 3; attempt++) {
    canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(source, 0, 0);
    const row = ctx.getImageData(0, height >> 1, width, 1).data;
    if (row.some((v, i) => i % 4 === 3 && v)) break;
  }
  return canvas;
}
