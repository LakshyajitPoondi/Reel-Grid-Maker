import { encodeFrames } from "../export/encode";
import { valid } from "../export/settings";
import { renderYearRecapFrame } from "./render";
import type { Request } from "./frames";
import type { YearRecapProject } from "./scene";
import {
  type VideoSample,
  Input,
  BlobSource,
  ALL_FORMATS,
  VideoSampleSink,
} from "mediabunny";
const font = new URL("../fonts/geist-latin-wght-normal.woff2", import.meta.url)
  .href;

type Stream = {
  input: Input;
  sink: VideoSampleSink;
  start: number;
  iterator?: AsyncGenerator<VideoSample, void, unknown>;
  current?: VideoSample;
  next?: VideoSample;
  canvas?: OffscreenCanvas;
};
const streams = new Map<File, Stream>();
let hero: File | undefined;
async function reset(entry: Stream) {
  entry.current?.close();
  entry.next?.close();
  entry.current = entry.next = undefined;
  await entry.iterator?.return();
  entry.iterator = undefined;
}
async function dispose(file: File) {
  const entry = streams.get(file);
  if (!entry) return;
  streams.delete(file);
  try {
    await reset(entry);
  } finally {
    entry.input.dispose();
  }
}
// Keep adjacent presentation samples for sequential reads. Seek from the
// closest keyframe on a wrap, a backwards jump or a discontinuous cut.
async function frame(entry: Stream, time: number) {
  if (
    !entry.current ||
    time < entry.current.timestamp ||
    time - entry.current.timestamp > 0.5
  ) {
    await reset(entry);
    entry.current = (await entry.sink.getSample(time)) ?? undefined;
    if (!entry.current) return;
    entry.iterator = entry.sink.samples(entry.current.timestamp);
  }
  while (entry.iterator) {
    if (!entry.next) {
      const incoming = await entry.iterator.next();
      if (incoming.done) {
        entry.iterator = undefined;
        break;
      }
      entry.next = incoming.value;
    }
    if (entry.next.timestamp > time) break;
    entry.current.close();
    entry.current = entry.next;
    entry.next = undefined;
  }
  return entry.current;
}
const native = new Set<File>();
const stills = new Map<File, { bitmap: ImageBitmap; edge: number }>();
async function decode(r: Request) {
  const file = r.media.file!;
  if (!r.media.clip) {
    let cached = stills.get(file);
    if (!cached || cached.edge < r.edge) {
      cached?.bitmap.close();
      const w = r.media.width!,
        h = r.media.height!,
        k = Math.min(1, r.edge / Math.max(w, h));
      const bitmap = await createImageBitmap(file, {
        resizeWidth: Math.max(1, Math.round(w * k)),
        resizeHeight: Math.max(1, Math.round(h * k)),
        resizeQuality: "high",
      });
      cached = { bitmap, edge: r.edge };
    }
    stills.delete(file);
    stills.set(file, cached);
    let bytes = 0;
    for (const [key, v] of [...stills].reverse()) {
      bytes += v.bitmap.width * v.bitmap.height * 4;
      if (bytes > 100 * 1024 ** 2 && key !== file) {
        stills.delete(key);
        v.bitmap.close();
      }
    }
    return createImageBitmap(cached.bitmap);
  }
  if (typeof VideoDecoder !== "undefined" && !native.has(file)) {
    try {
      let entry = streams.get(file);
      if (!entry) {
        if (streams.size >= 4) {
          const oldest = [...streams.keys()].find((f) => f !== hero)!;
          await dispose(oldest);
        }
        const input = new Input({
          source: new BlobSource(file),
          formats: ALL_FORMATS,
        });
        try {
          const track = await input.getPrimaryVideoTrack();
          if (!track || !(await track.canDecode()))
            throw Error("Unsupported track");
          entry = {
            input,
            sink: new VideoSampleSink(track),
            start: await track.getFirstTimestamp(),
          };
        } catch (e) {
          input.dispose();
          throw e;
        }
      }
      streams.delete(file);
      streams.set(file, entry);
      const sample = await frame(
        entry,
        entry.start + Math.round(r.time * 1e6) / 1e6,
      );
      if (sample) {
        const k = Math.min(
          1,
          r.edge / Math.max(sample.displayWidth, sample.displayHeight),
        );
        const w = Math.max(1, Math.round(sample.displayWidth * k)),
          h = Math.max(1, Math.round(sample.displayHeight * k));
        if (entry.canvas?.width !== w || entry.canvas.height !== h)
          entry.canvas = new OffscreenCanvas(w, h);
        const canvas = entry.canvas;
        sample.draw(
          canvas.getContext("2d")!,
          0,
          0,
          canvas.width,
          canvas.height,
        );
        return canvas.transferToImageBitmap();
      }
    } catch {
      native.add(file);
      await dispose(file);
    }
  }
  return new Promise<ImageBitmap>((resolve) => {
    self.addEventListener(
      "message",
      (e: MessageEvent) => resolve(e.data.bitmap),
      { once: true },
    );
    self.postMessage({ native: { file, time: r.time, edge: r.edge } });
  });
}
self.onmessage = async ({ data }) => {
  self.onmessage = null;
  const p: YearRecapProject = data.project,
    s = data.settings;
  try {
    hero = p.hero?.file;
    if (!valid(s, p.framed ? "9:16" : p.format, p.duration) || !p.photos.length)
      throw Error("Check export settings and memories.");
    const face = new FontFace("Geist", "url(" + font + ")", {
      weight: "100 900",
    });
    (self as unknown as { fonts: FontFaceSet }).fonts.add(await face.load());
    const blob = await encodeFrames(
      s,
      (stage, done) => self.postMessage({ stage, done }),
      (t, c) =>
        renderYearRecapFrame(
          p,
          t,
          c,
          "export",
          undefined,
          false,
          undefined,
          decode,
        ),
      data.pcm,
      p.audio?.volume,
    );
    self.postMessage({ blob });
  } catch (e) {
    self.postMessage({ error: String(e) });
  } finally {
    for (const file of streams.keys()) await dispose(file);
    for (const { bitmap } of stills.values()) bitmap.close();
  }
};
