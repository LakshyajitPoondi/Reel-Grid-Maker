import { grainLayer } from "../engine/grain.ts";
import {
  arrange,
  hasMontage,
  held,
  phase,
  montagePlan,
  cameraAt,
  project,
  smooth,
  clamp,
  type YearRecapProject,
} from "./scene.ts";
import { sourceTime, type Memory } from "./media.ts";
import { PreviewPool, exactFrame, type Request } from "./frames.ts";
type Target = HTMLCanvasElement | OffscreenCanvas;
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const layouts = new WeakMap<YearRecapProject, ReturnType<typeof arrange>>();
const backgrounds = new WeakMap<
  Target,
  { key: string; source: Texture; image: OffscreenCanvas }
>();

const schedules = new WeakMap<
  YearRecapProject,
  ReturnType<typeof montagePlan>
>();
function cuts(p: YearRecapProject) {
  if (!schedules.has(p)) schedules.set(p, montagePlan(p));
  return schedules.get(p)!;
}
export const approach = (p: YearRecapProject) =>
  Math.max(p.flight, p.drop - 1.2);
// A drawable the compositor borrows. Its owner keeps it alive past the frame.
export type Texture = ImageBitmap | OffscreenCanvas;
function background(
  ctx: Context,
  p: YearRecapProject,
  t: number,
  target: Target,
  bitmap?: Texture,
) {
  const { width: w, height: h } = target;
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, w, h);
  if (!p.hero || !bitmap) return;
  const push = p.push * (p.mode === "Cinematic push-in" ? 2.6 : 1);
  const cover =
    (p.crop === "Cover" ? Math.max : Math.min)(
      w / bitmap.width,
      h / bitmap.height,
    ) * p.zoom;
  const key = [p.hero.id, w, h, p.blur, p.brightness, cover, push].join("/");
  let cached = backgrounds.get(target);
  // Filter once per source. A photo stays put for the whole export, so this
  // layer is reused by every frame.
  const plain = !p.blur && p.brightness === 1;
  if (
    !(plain && p.hero.clip) &&
    (!cached || cached.key !== key || cached.source !== bitmap)
  ) {
    const factor = Math.min(
      1,
      cover * (1 + push),
      p.blur > 3 ? 1600 / Math.max(bitmap.width, bitmap.height) : 1,
    );
    const width = Math.max(1, Math.round(bitmap.width * factor)),
      height = Math.max(1, Math.round(bitmap.height * factor));
    const image =
      cached?.image.width === width && cached.image.height === height
        ? cached.image
        : new OffscreenCanvas(width, height);
    const layer = image.getContext("2d")!;
    layer.imageSmoothingQuality = "high";
    layer.clearRect(0, 0, width, height);
    layer.filter =
      "brightness(" +
      p.brightness +
      ") blur(" +
      (p.blur * Math.min(image.width, image.height)) / 1080 +
      "px)";
    layer.drawImage(bitmap, 0, 0, image.width, image.height);
    cached = { key, image, source: bitmap };
    backgrounds.set(target, cached);
  }
  const image = plain && p.hero.clip ? bitmap : cached!.image;
  const progress = smooth(t / p.duration);
  const scale =
    (p.crop === "Cover" ? Math.max : Math.min)(
      w / image.width,
      h / image.height,
    ) *
    p.zoom *
    (1 + push * (p.mode === "Reverse flight" ? 1 - progress : progress));
  const dw = image.width * scale,
    dh = image.height * scale;
  ctx.globalAlpha = (1 - p.dim) * (0.75 + 0.25 * smooth(t / p.build));
  ctx.drawImage(image, (w - dw) * p.x, (h - dh) * p.y, dw, dh);
  ctx.globalAlpha = 1;
}

export function visibleCards(
  p: YearRecapProject,
  time: number,
  w: number,
  h: number,
) {
  const camera = cameraAt(p, time);
  let planes = layouts.get(p);
  if (!planes) {
    planes = arrange(p);
    layouts.set(p, planes);
  }
  const cards = [];
  const start = approach(p);
  const target =
    p.transition === "Camera through memory" && time >= start && time < p.drop
      ? cuts(p)[0]?.ids[0]
      : undefined;
  let approachAmount = 0;
  if (target !== undefined) {
    // Dolly the sensor toward a fixed gate in world space. At depth 1 its
    // projected aperture matches the full-frame crop exactly.
    const anchor = cameraAt(p, start).position;
    // Ease the logarithm of the distance. The memory then grows at an even
    // perceived rate instead of lunging at the lens on the last few frames.
    const s = (time - start) / (p.drop - start),
      far = 5;
    const u = 1 - (far ** (1 - smooth(s)) - 1) / (far - 1);
    approachAmount = clamp(s * 1.25);
    const position = {
      x: anchor.x + 0.7,
      y: anchor.y - 0.45,
      z: anchor.z + far,
    };
    for (const axis of ["x", "y", "z"] as const)
      camera.position[axis] +=
        u * (position[axis] - (axis === "z" ? 1 : 0) - camera.position[axis]);
    const unit = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.min(w, h);
    const box = project(
      {
        position,
        width: w * unit,
        height: h * unit,
        roll: 0,
        spawnTime: start,
        mediaId: target,
        revealDuration: 0.12,
      },
      camera,
      w,
      h,
    );
    if (box)
      cards.push({
        ...box,
        opacity: smooth(s * 3.5),
        flash: 0,
        mediaId: target,
        spawn: start,
        gate: true,
      });
  }

  for (const plane of planes) {
    const age = time - plane.spawnTime;
    if (age < 0) continue;
    const box = project(plane, camera, w, h);
    if (!box) continue;
    const reveal = smooth(age / plane.revealDuration);
    const visibility =
      smooth((camera.far - box.depth) / 2.5) *
      (p.exit === "Fade" ? smooth((box.depth - camera.near) / 1.6) : 1);
    const opacity =
      (1 - smooth(approachAmount)) *
      // The travelling copy takes over from its own floating card.
      (plane.mediaId === target ? 1 - smooth(approachAmount * 3) : 1) *
      p.opacity *
      visibility *
      (p.entrance === "Hard pop" ||
      (p.flashes && p.entrance === "Fade" && p.reveal < 0.7)
        ? 1
        : reveal);
    if (opacity < 0.001) continue;
    const scale = p.entrance === "Scale reveal" ? 0.55 + 0.45 * reveal : 1;
    const flash =
      p.flashes
        ? (p.reveal >= 0.7 ? 0.09 : 0.2) *
          (1 - smooth(age / Math.min(0.17, plane.revealDuration)))
        : 0;
    cards.push({
      ...box,
      gate: false,
      width: box.width * scale,
      height: box.height * scale,
      opacity,
      flash,
      mediaId: plane.mediaId,
      spawn: plane.spawnTime,
    });
  }
  const visible = cards.sort((a, b) => b.depth - a.depth);
  const gate = visible.find((c) => c.gate);
  const nearest = visible.slice(-p.maxVisible);
  if (gate && !nearest.includes(gate)) return [gate, ...nearest.slice(1)];
  return nearest;
}

function title(
  ctx: Context,
  p: YearRecapProject,
  t: number,
  w: number,
  h: number,
) {
  if (!p.visible) return;
  const closing = phase(p, t) === "Montage",
    ending = t >= p.end;
  if (
    (closing && !p.bigTitle) ||
    (ending && !["Year title", "Year change"].includes(p.ending))
  )
    return;
  const fade =
    smooth((t - p.titleIn) / Math.min(1, p.build)) *
    (ending
      ? smooth((t - p.end) / 0.25)
      : 1 - smooth((t - p.end + p.titleOut) / p.titleOut));
  const montage = hasMontage(p);
  const grow =
    montage && p.bigTitle && !ending ? smooth((t - p.drop + 0.3) / 0.6) : 0;
  const leave =
    montage && !p.bigTitle && !ending
      ? 1 - smooth((t - p.drop + 0.35) / 0.35)
      : 1;
  const size =
    ((Math.min(w, h) * p.fontSize) / 100) * (0.88 + 0.12 * fade + grow * 1.35);
  const text = ending && p.ending === "Year change" ? p.outro : p.title;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = p.color;
  ctx.globalAlpha = p.textOpacity * fade * leave;
  ctx.shadowColor = "#0007";
  ctx.shadowBlur = size * 0.14;
  const face = 'px "' + p.font + '", ' + p.font + ", sans-serif";
  const heavy = Math.max(p.weight, 850);
  ctx.font =
    Math.round(p.weight + (heavy - p.weight) * grow) + " " + size + face;
  ctx.letterSpacing = p.spacing * size + "px";
  ctx.fillText(
    p.characters
      ? Array.from(text)
          .slice(0, Math.ceil(text.length * fade))
          .join("")
      : text,
    w * p.titleX,
    h * p.titleY,
    w * 0.9,
  );
  if (p.subtitle) {
    ctx.font = "500 " + size * 0.21 + face;
    ctx.letterSpacing = size * 0.025 + "px";
    ctx.fillText(p.subtitle, w * p.titleX, h * p.titleY + size * 0.64, w * 0.9);
  }
}

const shadows = new Map<string, OffscreenCanvas>();
const grid = 160;
// The blur is proportional to the card, so one small sprite per shape replaces
// a live blur pass, which at 4K covered hundreds of pixels for every card.
function shadow(a: number, b: number, radius: number) {
  const unit = grid / Math.min(a, b),
    w = Math.round(a * unit),
    h = Math.round(b * unit),
    pad = Math.round(grid * 0.2);
  const key = [w, h, radius].join("/");
  let sprite = shadows.get(key);
  if (!sprite) {
    sprite = new OffscreenCanvas(w + pad * 2, h + pad * 2);
    const ctx = sprite.getContext("2d")!;
    ctx.shadowColor = "rgba(0,0,0,.216)";
    ctx.shadowBlur = grid * 0.1;
    // Draw the caster outside the sprite, leaving only its shadow.
    ctx.shadowOffsetX = sprite.width * 2;
    ctx.beginPath();
    ctx.roundRect(pad - sprite.width * 2, pad, w, h, (grid * radius) / 100);
    ctx.fill();
    if (shadows.size >= 96) shadows.delete(shadows.keys().next().value!);
    shadows.set(key, sprite);
  }
  return { sprite, x: pad / w, y: pad / h };
}
const inner = new WeakMap<Target, OffscreenCanvas>();
export async function renderYearRecapFrame(
  p: YearRecapProject,
  time: number,
  target: Target,
  quality: "preview" | "export" = "preview",
  pool?: PreviewPool,
  playing = false,
  signal = new AbortController().signal,
  fetchFrame?: (r: Request) => Promise<Texture>,
) {
  const ctx = target.getContext("2d") as Context;
  const { width: w, height: h } = target;
  if (p.framed && h > w) {
    let scene = inner.get(target);
    if (!scene || scene.width !== w) {
      scene = new OffscreenCanvas(w, Math.round((w * 9) / 16));
      inner.set(target, scene);
    }
    await renderYearRecapFrame(
      p,
      time,
      scene,
      quality,
      pool,
      playing,
      signal,
      fetchFrame,
    );
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(scene, 0, (h - scene.height) / 2);
    return;
  }
  const ending = time >= p.end,
    loop = ending && p.ending === "Seamless loop";
  const plan = cuts(p);
  const index = ending
    ? -1
    : plan.reduce((i, c, j) => (c.time <= time ? j : i), -1);
  const active = plan[index];
  const style = index === 0 ? p.transition : p.accent;
  const mix =
    active && (style === "Crossfade" || (!p.flashes && style === "Flash"))
      ? smooth(
          (time - active.time) /
            Math.min(
              p.flashes ? 0.14 : index ? 0.35 : 0.5,
              ((plan[index + 1]?.time ?? p.end) - active.time) * 0.65,
            ),
        )
      : 1;
  const scene = !ending && (!active || (!index && mix < 1));
  const cards = scene ? visibleCards(p, time, w, h) : [];
  const resolve = hasMontage(p) ? 1 : 1 - smooth((time - p.end + 0.55) / 0.55);
  const requests: Request[] = [];
  function need(
    media: Memory,
    spawn: number,
    a: number,
    b: number,
    priority: number,
  ) {
    const size = Math.max(a, b);
    const key =
      media.id +
      "/" +
      (media.clip?.behavior === "Freeze"
        ? "freeze"
        : ending && spawn === time
          ? "still"
          : spawn);
    // Long edge of the source once it covers its box.
    function covering() {
      const iw = media.width ?? media.bitmap.width,
        ih = media.height ?? media.bitmap.height;
      return (
        Math.max(iw, ih) *
        Math.max(a / iw, b / ih) *
        (media === p.hero ? p.zoom : media.zoom)
      );
    }
    if (media.clip || fetchFrame)
      requests.push({
        media,
        key,
        time: media.clip ? sourceTime(media.clip, time - spawn) : 0,
        edge: fetchFrame
          ? Math.min(
              4096,
              Math.ceil((covering() * 1.1) / 256) * 256,
            )
          : size > 480
            ? 960
            : size > 200
              ? 480
              : 240,
        priority,
      });
    return key;
  }
  const heroKey =
    p.hero && (scene || ending)
      ? need(p.hero, loop ? time : 0, w, h, 5)
      : "";
  function panels(ids: number[], spawn: number, alpha: number) {
    const n = ids.length;
    return ids.map((id, i) => {
      const media = p.photos[id],
        a = w >= h ? w / n : w,
        b = w >= h ? h : h / n;
      return {
        x: w >= h ? a * i : 0,
        y: w >= h ? 0 : b * i,
        a,
        b,
        media,
        alpha,
        spawn,
        key: need(media, spawn, a, b, 5),
      };
    });
  }
  function shot(i: number, alpha: number) {
    return panels(
      plan[i].ids,
      !i && p.transition === "Camera through memory"
        ? approach(p)
        : plan[i].time,
      alpha,
    );
  }
  const holding = held(p);
  const layers = active
    ? [...(index > 0 && mix < 1 ? shot(index - 1, 1) : []), ...shot(index, mix)]
    : ending && p.ending === "Hold memory" && holding !== undefined
      ? panels([holding], time, 1)
      : [];
  // Dissolve the last shot into the ending rather than snapping back.
  if (ending && plan.length && p.accent === "Crossfade") {
    const left =
      1 - smooth((time - p.end) / Math.min(0.45, (p.duration - p.end) * 0.6));
    if (left > 0.001) layers.push(...shot(plan.length - 1, left));
  }
  if (pool && playing && quality === "preview") {
    if (active && p.hero && p.end - time < 0.16)
      need(p.hero, p.ending === "Seamless loop" ? p.end : 0, w, h, 2);
    const upcoming = plan[index + 1];
    if (!ending && upcoming && upcoming.time - time < 0.15) shot(index + 1, 0);
    if (scene)
      for (const c of visibleCards(p, time + 0.12, w, h))
        if (c.spawn > time) need(p.photos[c.mediaId], c.spawn, c.width, c.height, -1);
  }

  const keys = cards.map((c) =>
    need(
      p.photos[c.mediaId],
      c.spawn,
      c.width,
      c.height,
      c.gate ? 6 : Math.min(2, c.width / w + c.height / h) + 1 / c.depth,
    ),
  );
  // Resolve in paint order. An export borrows textures that outlive the frame:
  // closing one while the GPU still has its draw queued blanks that memory.
  let owned: ImageBitmap | undefined;
  const previewing = quality === "preview" ? pool : undefined;
  if (previewing) previewing.update(requests, playing);
  const source = (m: Memory, key: string) =>
    previewing?.cache.get(key)?.bitmap ?? m.bitmap;
  async function read(m: Memory, key: string) {
    owned?.close();
    owned = undefined;
    const request = requests.find((r) => r.key === key);
    if (!request) return m.bitmap;
    if (fetchFrame) {
      const texture = await fetchFrame(request);
      signal.throwIfAborted();
      return texture;
    }
    owned = await exactFrame(request, signal);
    signal.throwIfAborted();
    return owned;
  }
  ctx.save();
  try {
    ctx.resetTransform();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    background(
      ctx,
      p,
      loop ? 0 : time,
      target,
      heroKey && p.hero
        ? previewing
          ? source(p.hero, heroKey)
          : await read(p.hero, heroKey)
        : undefined,
    );
    for (const [index, card] of cards.entries()) {
      const {
        width: a,
        height: b,
        x,
        y,
        angle,
        opacity,
        flash,
        mediaId,
      } = card;
      const image = previewing
        ? source(p.photos[mediaId], keys[index])
        : await read(p.photos[mediaId], keys[index]);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha = opacity * resolve;
      if (p.shadow) {
        const s = shadow(a, b, card.gate ? 0 : p.radius);
        ctx.drawImage(
          s.sprite,
          -a * (0.5 + s.x),
          -b * (0.5 + s.y) + b * 0.035,
          a * (1 + 2 * s.x),
          b * (1 + 2 * s.y),
        );
      }
      ctx.beginPath();
      ctx.roundRect(
        -a / 2,
        -b / 2,
        a,
        b,
        card.gate ? 0 : (Math.min(a, b) * p.radius) / 100,
      );
      ctx.clip();
      const media = p.photos[mediaId];
      const fit = Math.max(a / image.width, b / image.height) * media.zoom;
      const sw = a / fit,
        sh = b / fit;
      ctx.drawImage(
        image,
        (image.width - sw) * media.x,
        (image.height - sh) * media.y,
        sw,
        sh,
        -a / 2,
        -b / 2,
        a,
        b,
      );
      if (flash) {
        ctx.fillStyle = "rgba(255,255,255," + flash + ")";
        ctx.fill();
      }
      if (p.border && !card.gate) {
        ctx.lineWidth = Math.min(a, b) * 0.025;
        ctx.strokeStyle = "rgba(255,255,255," + p.borderOpacity + ")";
        ctx.stroke();
      }
      ctx.restore();
    }
    for (const { x, y, a, b, key, media, alpha, spawn } of layers) {
      const frame = previewing ? source(media, key) : await read(media, key);
      // Full-frame shots keep drifting so the move into the slideshow does not
      // stop dead. The first one starts at exactly the size the camera reached.
      const shown = Math.max(0, time - Math.max(spawn, p.drop));
      const drift =
        spawn === time ? 1 : 1 + (0.028 * shown * shown) / (shown + 0.35);
      const s =
        Math.min(frame.width / a, frame.height / b) / media.zoom / drift;
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        frame,
        (frame.width - s * a) * media.x,
        (frame.height - s * b) * media.y,
        s * a,
        s * b,
        x,
        y,
        a,
        b,
      );
    }
    if (
      active &&
      style === "Flash" &&
      p.flashes &&
      (!index ||
        (index % 4 === 0 && active.time - plan[index - 4].time >= 0.45))
    ) {
      ctx.globalAlpha = 0.36 * (1 - smooth((time - active.time) / 0.15));
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, w, h);
    }
    if (ending && p.ending === "Fade to black") {
      ctx.globalAlpha = smooth((time - p.end) / (p.duration - p.end));
      ctx.fillStyle = "black";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = 1;
    if (p.vignette) {
      const gradient = ctx.createRadialGradient(
        w / 2,
        h / 2,
        0,
        w / 2,
        h / 2,
        Math.hypot(w, h) / 2,
      );
      gradient.addColorStop(0.35, "transparent");
      gradient.addColorStop(1, "rgba(0,0,0," + p.vignette + ")");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    }
    title(ctx, p, time, w, h);
  } finally {
    ctx.restore();
    owned?.close();
  }
  grainLayer(ctx, p.grain)?.(loop ? 0 : time);
}
