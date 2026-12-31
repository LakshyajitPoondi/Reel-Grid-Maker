import type { Photo } from "../project.ts";
import { load, photo } from "../engine/imageManager.ts";
export type Clip = {
  duration: number;
  trimStart: number;
  trimEnd: number;
  playbackRate: number;
  behavior: string;
  poster: number;
};
export type Memory = Photo & {
  type?: "image" | "video";
  width?: number;
  height?: number;
  clip?: Clip;
};
export function sourceTime(c: Clip, elapsed: number) {
  const start = Math.max(0, Math.min(c.trimStart, c.duration)),
    length = Math.min(c.trimEnd, c.duration) - start;
  if (length <= 0 || c.behavior === "Freeze") return start;
  const t = Math.max(0, elapsed) * c.playbackRate;
  return (
    start +
    (c.behavior === "Loop"
      ? t % length
      : Math.min(t, Math.max(0, length - 0.001)))
  );
}
export class Reader {
  v = document.createElement("video");
  duration = 0;
  file?: File;
  async open(file: File, signal: AbortSignal) {
    if (file === this.file) return;
    this.close();
    const v = this.v;
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = URL.createObjectURL(file);
    await this.wait("loadeddata", signal);
    if (v.duration === Infinity) {
      v.currentTime = 1e8;
      await this.wait("seeked", signal);
    }
    this.duration = Number.isFinite(v.duration)
      ? v.duration
      : v.seekable.length
        ? v.seekable.end(v.seekable.length - 1)
        : 0;
    if (
      !v.videoWidth ||
      !v.videoHeight ||
      !this.duration ||
      !Number.isFinite(this.duration)
    )
      throw Error("Missing video dimensions or duration");
    this.file = file;
  }
  private wait(event: string, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      const v = this.v;
      const clear = () => {
        clearTimeout(timer);
        v.removeEventListener(event, done);
        v.removeEventListener("error", fail);
        signal.removeEventListener("abort", fail);
      };
      const done = () => {
          clear();
          resolve();
        },
        fail = () => {
          clear();
          reject(Error(event + " " + v.error?.message));
        };
      const timer = setTimeout(fail, 10000);
      v.addEventListener(event, done);
      v.addEventListener("error", fail);
      signal.addEventListener("abort", fail);
      if (signal.aborted || v.error) fail();
    });
  }
  async read(file: File, time: number, edge: number, signal: AbortSignal) {
    await this.open(file, signal);
    const v = this.v;
    time = Math.min(time, Math.max(0, this.duration - 0.001));
    if (v.currentTime !== time || v.seeking) {
      v.currentTime = time;
      await this.wait("seeked", signal);
    }
    signal.throwIfAborted();
    const k = Math.min(1, edge / Math.max(v.videoWidth, v.videoHeight));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(v.videoWidth * k)),
      Math.max(1, Math.round(v.videoHeight * k)),
    );
    canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
    return canvas.transferToImageBitmap();
  }
  close() {
    const v = this.v;
    if (v.hasAttribute("src")) {
      URL.revokeObjectURL(v.src);
      v.removeAttribute("src");
      v.load();
    }
    this.file = undefined;
  }
}
export async function poster(file: File, at?: number): Promise<Memory> {
  const reader = new Reader(),
    signal = new AbortController().signal;
  try {
    await reader.open(file, signal);
    const duration = reader.duration,
      { videoWidth: width, videoHeight: height } = reader.v;
    const position = at ?? Math.min(0.8, duration * 0.2);
    const bitmap = await reader.read(file, position, 384, signal);
    return {
      ...photo(bitmap, file.name, file),
      type: "video",
      width,
      height,
      aspect: width / height,
      clip: {
        duration,
        trimStart: 0,
        trimEnd: duration,
        playbackRate: 1,
        behavior: "Loop",
        poster: position,
      },
    };
  } finally {
    reader.close();
  }
}
export async function importMedia(files: File[], edge: number) {
  const result: Memory[] = [];
  for (const file of files)
    try {
      if (
        /\.(mp4|webm|mov)$/i.test(file.name) ||
        /^video\/(mp4|webm|quicktime)$/.test(file.type)
      )
        result.push(await poster(file));
      else result.push({ ...(await load([file], edge))[0], type: "image" });
    } catch (e) {
      result.forEach((m) => m.bitmap.close());
      throw Error(
        file.name +
          " could not be decoded. Check for damage or try JPEG, PNG, WebP, AVIF, MP4, WebM or MOV with a browser-supported codec. " +
          e,
      );
    }
  return result;
}
