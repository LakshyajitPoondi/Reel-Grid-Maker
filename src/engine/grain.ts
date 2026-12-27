export interface Grain {
  enabled?: boolean;
  seed?: number;
  speed?: number;
  intensity: number;
  size: number;
  mono: boolean;
  animated: boolean;
}
const side = 128;
export function noise(seed: number, mono: boolean) {
  const data = new Uint8ClampedArray(side * side * 4);
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed >>> 24;
  }
  function sample() {
    return (random() + random()) / 2;
  }
  for (let i = 0; i < data.length; i += 4) {
    data[i] = sample();
    data[i + 1] = mono ? data[i] : sample();
    data[i + 2] = mono ? data[i] : sample();
    data[i + 3] = 255;
  }
  return data;
}
const pools = new Map<string, OffscreenCanvas[]>();
export function grainLayer(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  grain: Grain,
) {
  if (grain.enabled === false || !grain.intensity) return;
  const key = String(grain.mono) + (grain.seed ?? 73);
  if (pools.size >= 4 && !pools.has(key))
    pools.delete(pools.keys().next().value!);
  if (!pools.has(key))
    pools.set(
      key,
      Array.from({ length: 8 }, (_, i) => {
        const tile = new OffscreenCanvas(side, side);
        tile
          .getContext("2d")!
          .putImageData(
            new ImageData(noise(i + (grain.seed ?? 73), grain.mono), side),
            0,
            0,
          );
        return tile;
      }),
    );
  const { width, height } = ctx.canvas;
  const scale = (grain.size * Math.min(width, height)) / 1080;
  const patterns = pools
    .get(key)!
    .map((tile) => ctx.createPattern(tile, "repeat")!);
  return (seconds: number) => {
    const frame = grain.animated
      ? Math.floor(seconds * (grain.speed ?? 24))
      : 0;
    ctx.save();
    ctx.globalAlpha = grain.intensity;
    ctx.globalCompositeOperation = "overlay";
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = patterns[frame % patterns.length];
    ctx.scale(scale, scale);
    ctx.translate(-((frame * 31) % side), -((frame * 47) % side));
    ctx.fillRect(0, 0, width / scale + side, height / scale + side);
    ctx.restore();
  };
}
