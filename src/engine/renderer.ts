import { formats, type Project, type Photo } from "../project.ts";
import { geometry } from "./grid.ts";
import { order, progress } from "./motion.ts";
import { cues, timing, frameAt } from "./timing.ts";
import { grainLayer } from "./grain.ts";

type Target = HTMLCanvasElement | OffscreenCanvas;
import { photoRect, paintPhoto } from "./photo.ts";
export * from "./photo.ts";
type Texture = { photo?: Photo; surface: OffscreenCanvas };

import { cut } from "./editorial.ts";
import { rankTiles, analyzePhoto, type Analysis } from "./tiles.ts";
import { waves, flap } from "./waves.ts";

const orders = new WeakMap<
  Analysis,
  { source: Analysis; key: string; result: ReturnType<typeof rankTiles> }
>();
export function wavePlan(p: Project, index: number, plan = timing(p)) {
  const c = cut(p, index),
    s = plan.scenes[index],
    fps = p.output.fps;
  const a = analyzePhoto(p, p.photos[index]),
    b = analyzePhoto(p, p.photos[(index + 1) % p.photos.length]);
  const key = [
    c.mode,
    c.coherence,
    c.shuffle,
    c.seed,
    c.bias,
    p.grid.cols,
  ].join("/");
  let cached = orders.get(b);
  if (!cached || cached.source !== a || cached.key !== key) {
    cached = { source: a, key, result: rankTiles(a, b, c, p.grid.cols) };
    orders.set(b, cached);
  }
  const pulses: number[] = [];
  if (c.sync && p.timing.mode === "BPM") {
    for (let k = -Math.ceil(s.beats * c.sync); k <= s.beats * c.sync; k++) {
      pulses.push(
        (plan.map.at(s.beat + k / c.sync) - plan.map.at(s.beat)) * fps +
          Math.floor(Math.round((s.end - s.start) * fps) / 2),
      );
    }
  }
  return {
    ...cached.result,
    ...waves(
      cached.result.ids,
      c,
      Math.max(1, Math.round((s.end - s.start) * fps)),
      fps,
      pulses,
    ),
    analysis: b,
  };
}
type Schedule = {
  project: Project;
  plan: ReturnType<typeof timing>;
  schedules: ReturnType<typeof cues>[];
};
function schedule(project: Project, previous?: Schedule): Schedule {
  const old = previous?.project;
  if (
    previous &&
    old &&
    old.photos === project.photos &&
    old.format === project.format &&
    old.grid === project.grid &&
    old.fit === project.fit &&
    old.engine === project.engine &&
    old.output.fps === project.output.fps &&
    old.pattern === project.pattern &&
    old.seed === project.seed &&
    old.animation === project.animation &&
    old.timing === project.timing &&
    old.custom === project.custom &&
    old.overrides === project.overrides &&
    old.audio === project.audio
  )
    return previous;
  const plan = timing(project);
  return {
    project,
    plan,
    schedules: project.photos.map((_, index) =>
      project.engine && !plan.batchMode
        ? wavePlan(project, index, plan)
        : cues(order(project, index), project, index, plan),
    ),
  };
}
function prepare(
  project: Project,
  target: Target,
  cache: Texture[],
  previous?: Schedule,
) {
  const { width, height } = target;
  const ctx = target.getContext("2d") as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  const { grid, photos, timing: t } = project;
  const [w, h] = formats[project.format];
  const sx = width / w,
    sy = height / h;
  const tiles = geometry(project.format, grid).map((tile) => {
    const x = Math.round(tile.x * sx),
      y = Math.round(tile.y * sy);
    return {
      x,
      y,
      w: Math.round((tile.x + tile.w) * sx) - x,
      h: Math.round((tile.y + tile.h) * sy) - y,
    };
  });
  const layer = grainLayer(ctx, project.grain);
  const scheduled = schedule(project, previous),
    { plan, schedules } = scheduled;
  const { scenes } = plan;
  for (const slot of cache) {
    if (slot.photo && !photos.includes(slot.photo)) slot.photo = undefined;
  }
  function texture(photo: Photo, pinned?: OffscreenCanvas) {
    for (const slot of cache) if (slot.photo === photo) return slot.surface;
    let slot = cache[0]?.surface === pinned ? cache[1] : cache[0];
    if (!slot) {
      slot = { surface: new OffscreenCanvas(width, height) };
      cache.push(slot);
    }
    const surface = slot.surface;
    const brush = surface.getContext("2d")!;
    brush.fillStyle = "black";
    brush.fillRect(0, 0, width, height);
    paintPhoto(brush, photo, photoRect(photo, width, height, project.fit));
    slot.photo = photo;
    return surface;
  }
  const lines = new Path2D();

  const first = tiles[0],
    last = tiles.at(-1)!,
    bw = last.x + last.w - first.x,
    bh = last.y + last.h - first.y;
  for (const { x, y, w, h } of tiles)
    if (grid.radius) lines.roundRect(x, y, w, h, grid.radius * sx);
    else lines.rect(x, y, w, h);

  const overlay = new Path2D();
  const line = Math.max(1, Math.round(grid.thickness * sx));
  const inset = Math.floor(line / 2);
  if (!grid.gapX && !grid.gapY && !grid.radius) {
    for (let i = 1; i < grid.cols; i++)
      overlay.rect(tiles[i].x - inset, first.y, line, bh);
    for (let i = 1; i < grid.rows; i++)
      overlay.rect(first.x, tiles[i * grid.cols].y - inset, bw, line);
  }
  function draw(time: number) {
    ctx.save();
    ctx.resetTransform();
    ctx.globalAlpha = 1;

    ctx.clearRect(0, 0, width, height);
    if (grid.visible) {
      ctx.fillStyle = grid.background;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.fillStyle = grid.gapColor;
    ctx.fillRect(first.x, first.y, bw, bh);
    ctx.save();
    if (grid.radius) ctx.clip(lines);

    if (photos.length) {
      const { seconds, index, elapsed } = frameAt(project, plan, time);
      const { starts, fade } = schedules[index];
      const { animation: a } = scenes[index];
      const stepped = project.engine && !plan.batchMode;
      const current = texture(photos[index]);
      // Keep the current texture pinned while loading its neighbour on backward seeks.
      const next =
        elapsed >= 0 && (t.loop || index + 1 < photos.length)
          ? texture(photos[(index + 1) % photos.length], current)
          : null;
      if (!next && !grid.gapX && !grid.gapY)
        ctx.drawImage(
          current,
          first.x,
          first.y,
          bw,
          bh,
          first.x,
          first.y,
          bw,
          bh,
        );
      else
        for (let i = 0; i < tiles.length; i++) {
          const { x, y, w, h } = tiles[i];
          if (!w || !h) continue;
          const age = elapsed - starts[i];

          const alpha = next
            ? stepped
              ? Math.min(
                  1,
                  Math.max(
                    0,
                    Math.round(age * project.output.fps) /
                      Math.round(fade * project.output.fps),
                  ),
                )
              : progress(age, fade, a.ease)
            : 0;
          if (!next || alpha === 0 || alpha === 1) {
            ctx.drawImage(
              next && alpha === 1 ? next : current,
              x,
              y,
              w,
              h,
              x,
              y,
              w,
              h,
            );
            continue;
          }
          if (stepped) {
            flap(ctx, current, next, x, y, w, h, alpha);
            continue;
          }
          const flip = a.effect.endsWith("flip"),
            horizontal = a.effect.startsWith("Horizontal");
          if (!flip) ctx.drawImage(current, x, y, w, h, x, y, w, h);
          if (a.effect === "Crossfade" || a.effect === "Hard cut") {
            ctx.globalAlpha = alpha;
            ctx.drawImage(next, x, y, w, h, x, y, w, h);
            ctx.globalAlpha = 1;
          } else if (a.effect.endsWith("slide")) {
            const dx = horizontal ? (1 - alpha) * w : 0,
              dy = horizontal ? 0 : (1 - alpha) * h;
            ctx.drawImage(
              next,
              x + (a.backward ? 0 : dx),
              y + (a.backward ? 0 : dy),
              w - dx,
              h - dy,
              x + (a.backward ? dx : 0),
              y + (a.backward ? dy : 0),
              w - dx,
              h - dy,
            );
          } else {
            const factor = flip ? Math.abs(1 - 2 * alpha) : alpha;
            const dw = w * (flip && !horizontal ? 1 : factor),
              dh = h * (flip && horizontal ? 1 : factor);
            if (dw && dh)
              ctx.drawImage(
                flip && alpha < 0.5 ? current : next,
                x,
                y,
                w,
                h,
                x + (w - dw) / 2,
                y + (h - dh) / 2,
                dw,
                dh,
              );
          }
        }
      if (layer) {
        ctx.save();
        ctx.clip(lines);
        layer(seconds);
        ctx.restore();
      }
    }
    ctx.restore();
    if (photos.length) {
      if (grid.border) {
        ctx.strokeStyle = grid.borderColor;
        const b = (ctx.lineWidth = Math.min(grid.border * sx, bw / 2, bh / 2));
        ctx.strokeRect(first.x + b / 2, first.y + b / 2, bw - b, bh - b);
      }

      if (grid.lines) {
        ctx.globalAlpha = grid.opacity;
        ctx.lineWidth = grid.thickness * sx;
        ctx.strokeStyle = grid.color;
        if (grid.gapX || grid.gapY || grid.radius) ctx.stroke(lines);
        else {
          ctx.fillStyle = grid.color;
          ctx.fill(overlay);
        }
      }
    }
    ctx.restore();
  }
  return { width, height, project, draw, cache, scheduled };
}
const plans = new WeakMap<Target, ReturnType<typeof prepare>>();
export function renderFrame(seconds: number, project: Project, target: Target) {
  let plan = plans.get(target);
  if (
    plan?.project !== project ||
    plan.width !== target.width ||
    plan.height !== target.height
  ) {
    const reuse =
      plan &&
      plan.width === target.width &&
      plan.height === target.height &&
      plan.project.fit === project.fit;
    plan = prepare(project, target, reuse ? plan!.cache : [], plan?.scheduled);
    plans.set(target, plan);
  }
  plan.draw(seconds);
}

export function outputRange(project: Project) {
  const total = timing(project).total;
  const end = Math.max(0, Math.min(project.output.end ?? total, total));
  const start = Math.max(
    0,
    Math.min(project.output.start, Math.max(0, end - 1 / project.output.fps)),
  );
  return { ...project.output, start, end };
}
// Phase 5 can consume these frames without a second composition renderer.
export function renderOutputFrame(
  index: number,
  project: Project,
  target: Target,
) {
  const { width, height, start, end, fps } = outputRange(project);
  const t = start + index / fps;
  if (!Number.isInteger(index) || index < 0 || t >= end)
    throw RangeError("Frame outside export range");
  if (target.width !== width) target.width = width;
  if (target.height !== height) target.height = height;
  renderFrame(t, project, target);
}
