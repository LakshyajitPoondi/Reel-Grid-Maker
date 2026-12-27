import type { Photo, Project } from "../project.ts";
export function placement(
  width: number,
  height: number,
  sourceW: number,
  sourceH: number,
  fit: Project["fit"],
  photo: Pick<Photo, "x" | "y" | "zoom">,
) {
  const scale =
    (fit === "Cover" ? Math.max : Math.min)(width / sourceW, height / sourceH) *
    photo.zoom;
  const w = sourceW * scale,
    h = sourceH * scale;
  return { x: (width - w) * photo.x, y: (height - h) * photo.y, w, h };
}

export function photoRect(
  photo: Photo,
  width: number,
  height: number,
  fit: Project["fit"],
) {
  const swap = (photo.rotation ?? 0) % 180 !== 0;
  const h = photo.bitmap.height,
    w = photo.aspect ? h * photo.aspect : photo.bitmap.width;
  const [l, t, r, b] = (photo.trimBorder && photo.borderCrop) || [0, 0, 0, 0];
  const cw = w * (1 - l - r),
    ch = h * (1 - t - b);
  return placement(
    width,
    height,
    swap ? ch : cw,
    swap ? cw : ch,
    photo.fit ?? fit,
    photo,
  );
}
export function paintPhoto(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  p: Photo,
  rect: ReturnType<typeof placement>,
) {
  const { x, y, w, h } = rect;
  function draw(x: number, y: number, w: number, h: number) {
    if (!p.trimBorder || !p.borderCrop)
      return ctx.drawImage(p.bitmap, x, y, w, h);
    const [l, t, r, b] = p.borderCrop,
      { width, height } = p.bitmap;
    ctx.drawImage(
      p.bitmap,
      l * width,
      t * height,
      (1 - l - r) * width,
      (1 - t - b) * height,
      x,
      y,
      w,
      h,
    );
  }
  if (!p.rotation && !p.flipX && !p.flipY) return draw(x, y, w, h);
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.scale(p.flipX ? -1 : 1, p.flipY ? -1 : 1);
  ctx.rotate(((p.rotation ?? 0) * Math.PI) / 180);
  if ((p.rotation ?? 0) % 180) draw(-h / 2, -w / 2, h, w);
  else draw(-w / 2, -h / 2, w, h);
  ctx.restore();
}
