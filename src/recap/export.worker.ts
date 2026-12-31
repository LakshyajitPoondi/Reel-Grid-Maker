import { encodeFrames } from "../export/encode";
import { valid } from "../export/settings";
import { renderYearRecapFrame, type Texture } from "./render";
import type { Request } from "./frames";
import type { YearRecapProject } from "./scene";
import {
  type VideoSample,
  Input,
  BlobSource,
  ALL_FORMATS,
  VideoSampleSink,
} from "mediabunny";
import { loadFont } from "./fonts";
import { Stills } from "./stills";

type Stream = {
  input: Input;
  sink: VideoSampleSink;
  start: number;
  iterator?: AsyncGenerator<VideoSample, void, unknown>;
  current?: VideoSample;
  next?: VideoSample;
  used: number;
};
const streams = new Map<File, Stream>();
// Decoders kept open between frames. Clips on screen are never evicted, so a
// busy frame does not reopen and seek every file it shows.
const idle = 6;
let current = 0;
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
let stills: Stills;
// One surface per card. Two cards can show the same file at different times.
const surfaces = new Map<string, { canvas: OffscreenCanvas; used: number }>();
let borrowed: ImageBitmap[] = [],
  retired: ImageBitmap[] = [];
// Runs after the encoder has captured a frame.
async function settle() {
  stills.sweep();
  for (const bitmap of retired) bitmap.close();
  retired = borrowed;
  borrowed = [];
  for (const [key, v] of surfaces)
    if (v.used < current) {
      v.canvas.width = v.canvas.height = 1;
      surfaces.delete(key);
    }
  for (const [file, entry] of [...streams])
    if (streams.size > idle && entry.used < current && file !== hero)
      await dispose(file);
  current++;
}
async function open(file: File): Promise<Stream> {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw Error("Unsupported track");
    return {
      input,
      sink: new VideoSampleSink(track),
      start: await track.getFirstTimestamp(),
      used: current,
    };
  } catch (e) {
    input.dispose();
    throw e;
  }
}
async function sampleAt(file: File, time: number) {
  let entry = streams.get(file);
  if (!entry) {
    entry = await open(file);
    streams.set(file, entry);
  }
  entry.used = current;
  return frame(entry, entry.start + Math.round(time * 1e6) / 1e6);
}
async function decode(r: Request): Promise<Texture> {
  if (!r.media.clip) return stills.get(r);
  const file = r.media.file!;
  if (typeof VideoDecoder !== "undefined" && !native.has(file)) {
    try {
      let sample: VideoSample | undefined;
      try {
        sample = await sampleAt(file, r.time);
      } catch {
        // Hardware decoders are limited. Release the others and retry before
        // giving this file up to the slower native path.
        for (const other of [...streams.keys()]) await dispose(other);
        sample = await sampleAt(file, r.time);
      }
      if (sample) {
        const k = Math.min(
          1,
          r.edge / Math.max(sample.displayWidth, sample.displayHeight),
        );
        const w = Math.max(1, Math.round(sample.displayWidth * k)),
          h = Math.max(1, Math.round(sample.displayHeight * k));
        let surface = surfaces.get(r.key);
        if (surface?.canvas.width !== w || surface.canvas.height !== h) {
          surface = { canvas: new OffscreenCanvas(w, h), used: current };
          surfaces.set(r.key, surface);
        }
        surface.used = current;
        sample.draw(surface.canvas.getContext("2d")!, 0, 0, w, h);
        return surface.canvas;
      }
    } catch {
      native.add(file);
      await dispose(file);
    }
  }
  return new Promise<ImageBitmap>((resolve) => {
    self.addEventListener(
      "message",
      (e: MessageEvent) => {
        borrowed.push(e.data.bitmap);
        resolve(e.data.bitmap);
      },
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
    stills = new Stills(Math.max(s.width, s.height) / 2);
    await loadFont(p.font).catch(() => loadFont("Geist"));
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
      settle,
    );
    self.postMessage({ blob });
  } catch (e) {
    self.postMessage({ error: String(e) });
  } finally {
    for (const file of streams.keys()) await dispose(file);
    stills?.dispose();
  }
};
