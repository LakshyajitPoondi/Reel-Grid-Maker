import type { Photo } from "../project.ts";
import { features } from "./colour.ts";
import { detectBorder } from "./borders.ts";
let serial = 0;
export function photo(bitmap: ImageBitmap, name: string, file?: File): Photo {
  const thumb = new OffscreenCanvas(160, 160);
  const ctx = thumb.getContext("2d", { willReadFrequently: true })!;
  const size = Math.min(bitmap.width, bitmap.height);
  ctx.drawImage(
    bitmap,
    (bitmap.width - size) / 2,
    (bitmap.height - size) / 2,
    size,
    size,
    0,
    0,
    160,
    160,
  );
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 160;
  canvas.getContext("2d")!.drawImage(thumb, 0, 0);
  ctx.clearRect(0, 0, 160, 160);
  ctx.drawImage(bitmap, 0, 0, 160, 160);
  const borderCrop = detectBorder(ctx.getImageData(0, 0, 160, 160).data, 160);
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, 24, 24);
  ctx.drawImage(bitmap, 0, 0, 24, 24);
  return {
    borderCrop,
    id: ++serial,
    aspect: bitmap.width / bitmap.height,
    file,
    features: features(ctx.getImageData(0, 0, 24, 24).data, 24),
    bitmap,
    name,
    thumb: canvas.toDataURL("image/jpeg"),
    x: 0.5,
    y: 0.5,
    zoom: 1,
  };
}
export async function load(files: File[], maxEdge = 1920) {
  const photos: Photo[] = [];
  try {
    for (const file of files) {
      if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type))
        throw Error("Choose JPEG, PNG, WebP or AVIF files.");
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const scale = Math.min(
          1,
          maxEdge / Math.max(img.naturalWidth, img.naturalHeight),
        );
        const bitmap = await createImageBitmap(img, {
          resizeWidth: Math.max(1, Math.round(img.naturalWidth * scale)),
          resizeHeight: Math.max(1, Math.round(img.naturalHeight * scale)),
          resizeQuality: "high",
        });
        try {
          photos.push(
            Object.assign(photo(bitmap, file.name, file), {
              width: img.naturalWidth,
              height: img.naturalHeight,
            }),
          );
        } catch (error) {
          bitmap.close();
          throw error;
        }
        img.removeAttribute("src");
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    return photos;
  } catch (error) {
    photos.forEach((p) => p.bitmap.close());
    throw error;
  }
}
export async function samples() {
  const img = new Image();
  img.src = "/samples.png";
  await img.decode();
  const w = Math.floor(img.width / 3),
    h = Math.floor(img.height / 2);
  return Promise.all(
    ["Alpenglow", "Shoreline", "Evergreen", "Dunes", "Glacier", "Twilight"].map(
      async (name, i) =>
        photo(
          await createImageBitmap(
            img,
            (i % 3) * w + 6,
            Math.floor(i / 3) * h + 6,
            w - 12,
            h - 12,
          ),
          name,
        ),
    ),
  );
}
