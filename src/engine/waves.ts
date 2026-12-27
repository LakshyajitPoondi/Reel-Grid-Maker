import type { Cut } from "./editorial.ts";

export function waves(
  ids: number[],
  c: Cut,
  frames: number,
  fps: number,
  pulses: number[] = [],
) {
  const requested = Math.max(1, Math.round((c.flip * fps) / 24));
  const count = Math.max(
    1,
    Math.min(c.steps, ids.length, Math.floor((frames + 1) / 3)),
  );
  const length = Math.min(requested, Math.floor((frames + 1) / count) - 1);
  const span = frames - length;
  const base =
    count === 5
      ? [20, 25, 20, 15]
      : count === 3
        ? [30, 50]
        : Array(count - 1).fill(1);
  const weights = base.map(
    (w, i) => w * Math.exp(c.distribution * (i / (count - 2 || 1) - 0.5) * 3),
  );
  const reserve = Math.min(
    ids.length - count + 1,
    Math.max(1, Math.round(ids.length * c.final)),
  );
  const scale = (ids.length - reserve) / weights.reduce((a, b) => a + b, 0);
  const starts: number[] = [],
    wave: number[] = [],
    times: number[] = [];
  let used = 0,
    cumulative = 0,
    last = -length - 1;
  for (let j = 0; j < count; j++) {
    const u = count === 1 ? 0.5 : j / (count - 1);
    const target =
      span * (u <= 0.5 ? 2 * u * c.peak : c.peak + (2 * u - 1) * (1 - c.peak));
    const min = last + length + 1,
      max = span - (count - j - 1) * (length + 1);
    let start = Math.max(min, Math.min(max, Math.round(target)));
    if (j && j < count - 1 && pulses.length) {
      const options = pulses
        .map((t) => Math.round(t - length / 2))
        .filter((t) => t >= min && t <= max);
      if (options.length)
        start = options.reduce((a, b) =>
          Math.abs(a - target) < Math.abs(b - target) ? a : b,
        );
    }
    times.push(start);
    last = start;
    cumulative += (weights[j] ?? 0) * scale;
    const end =
      j === count - 1
        ? ids.length
        : Math.max(
            used + 1,
            Math.min(
              ids.length - reserve - (count - 2 - j),
              Math.round(cumulative),
            ),
          );
    while (used < end) {
      const id = ids[used++];
      starts[id] = start / fps;
      wave[id] = j;
    }
  }
  return { starts, fade: length / fps, wave, times };
}

export function flap(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  current: OffscreenCanvas,
  next: OffscreenCanvas,
  x: number,
  y: number,
  w: number,
  h: number,
  phase: number,
) {
  // The incoming upper plate is exposed first. The outgoing lower plate stays
  // in place until the new face rolls down over it. No empty pixels or blends.
  const front = phase <= 0.5;
  const height = Math.max(
    1,
    Math.round(h * Math.abs(Math.cos(Math.PI * phase))),
  );
  const top = y + Math.floor((h - height) / 2);
  const split = Math.floor(h / 2);
  if (split) ctx.drawImage(next, x, y, w, split, x, y, w, split);
  ctx.drawImage(
    current,
    x,
    y + split,
    w,
    h - split,
    x,
    y + split,
    w,
    h - split,
  );
  ctx.fillStyle = "black";
  ctx.globalAlpha = 0.1 * (1 - height / h);
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
  ctx.drawImage(front ? current : next, x, y, w, h, x, top, w, height);
  ctx.fillStyle = "black";
  ctx.globalAlpha = 0.18 * (1 - height / h);
  ctx.fillRect(x, top, w, height);
  ctx.globalAlpha = 1;
}
