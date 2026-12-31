import { probe, us, frameCount, valid, type Settings } from "./settings";
import { mp4, type Stream } from "./mp4";
import { encodeSound, type PCM } from "./sound";
import { webm } from "./webm";
import { renderFrame } from "../engine/renderer";
import { timing, frameAt } from "../engine/timing";
import type { Project } from "../project";
export async function encode(
  p: Project,
  s: Settings,
  report: (stage: string, count: number) => void,
  pcm?: PCM,
) {
  p = { ...p, output: { ...p.output, fps: s.fps } };
  const plan = timing(p);
  if (!p.photos.length || !valid(s, p.format, plan.total))
    throw Error("Check photos, dimensions and export range.");
  const loaded = new Set<number>();
  try {
    return await encodeFrames(
      s,
      report,
      async (seconds, canvas) => {
        await sources(seconds);
        renderFrame(seconds, p, canvas);
      },
      pcm,
      p.audio?.volume,
    );
  } finally {
    for (const i of loaded) p.photos[i].bitmap.close();
  }
  async function sources(time: number) {
    const { index: i } = frameAt(p, plan, time);
    const next = (i + 1) % p.photos.length;
    for (const j of loaded)
      if (j !== i && j !== next) {
        p.photos[j].bitmap.close();
        loaded.delete(j);
      }
    for (const j of [i, next]) {
      const photo = p.photos[j];
      if (!photo.file || loaded.has(j)) continue;
      const original = await createImageBitmap(photo.file);
      try {
        const max = Math.min(
          4096,
          Math.max(s.width, s.height) * photo.zoom * 1.5,
        );
        const scale = Math.min(
          1,
          max / Math.max(original.width, original.height),
        );
        photo.bitmap =
          scale === 1
            ? original
            : await createImageBitmap(original, {
                resizeWidth: Math.max(1, Math.round(original.width * scale)),
                resizeHeight: Math.max(1, Math.round(original.height * scale)),
                resizeQuality: "high",
              });
        loaded.add(j);
      } finally {
        if (original !== photo.bitmap) original.close();
      }
    }
  }
}
export async function encodeFrames(
  s: Settings,
  report: (stage: string, count: number) => void,
  draw: (t: number, c: OffscreenCanvas) => Promise<void>,
  pcm?: PCM,
  volume = 1,
) {
  const config = await probe(s);
  if (s.audioRate && !pcm) throw Error("Missing audio.");
  if (pcm) report("Encoding audio", 0);
  const audio = pcm ? await encodeSound(s, pcm, volume) : undefined;
  let bytes = 0;
  const v: Stream = { packets: [] };
  let error: Error | undefined;
  const encoder = new VideoEncoder({
    error: (e) => (error = e),
    output: (chunk, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d) {
        const next = new Uint8Array(d as ArrayBuffer);
        const old = v.config;
        if (
          old &&
          (old.length !== next.length || next.some((b, i) => old[i] !== b))
        ) {
          error = Error("Video configuration changed during encoding.");
          return;
        }
        v.config = next;
      }
      bytes += chunk.byteLength;
      if (bytes > 512 * 1024 * 1024) {
        error = Error("Video exceeded 512 MiB. Reduce duration or quality.");
        return;
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      v.packets.push({
        data,
        time: chunk.timestamp,
        key: chunk.type === "key",
      });
    },
  });
  const canvas = new OffscreenCanvas(s.width, s.height);
  const count = frameCount(s);
  try {
    if (!canvas.getContext("2d", { alpha: false, colorSpace: "srgb" }))
      throw Error("Canvas allocation failed.");
    encoder.configure(config);
    for (let i = 0; i < count; i++) {
      while (encoder.encodeQueueSize >= 4 && !error)
        await new Promise((r) => setTimeout(r, 4));
      if (error) throw error;
      const seconds = s.start + i / s.fps;
      await draw(seconds, canvas);
      const timestamp = us(i, s.fps);
      const frame = new VideoFrame(canvas, {
        timestamp,
        duration: us(i + 1, s.fps) - timestamp,
      });
      try {
        encoder.encode(frame, { keyFrame: i % (2 * s.fps) === 0 });
      } finally {
        frame.close();
      }
      if (i % 5 === 0) report("Rendering & encoding", i + 1);
    }
    report("Finishing video", count);
    await encoder.flush();
    if (error) throw error;
    if (
      !v.packets[0]?.key ||
      v.packets.length !== count ||
      v.packets.some((x, i) => Math.abs(x.time - us(i, s.fps)) > 2)
    )
      throw Error(
        "Encoder dropped or reordered frames. Try a lower frame rate.",
      );
    report("Muxing", count);
    return s.webm ? webm(s, v, audio) : mp4(s, v, audio);
  } finally {
    if (encoder.state !== "closed") encoder.close();
    canvas.width = canvas.height = 1;
  }
}
