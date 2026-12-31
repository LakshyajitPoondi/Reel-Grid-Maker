import { Reader, type Memory } from "./media.ts";
export type Request = {
  key: string;
  media: Memory;
  time: number;
  edge: number;
  priority: number;
};
type Frame = { bitmap: ImageBitmap; time: number; stamp: number; edge: number };
type Slot = { reader: Reader; job?: Request; abort?: AbortController };
export class PreviewPool {
  slots: Slot[] = [];
  cache = new Map<string, Frame>();
  wanted = new Map<string, Request>();
  failed = new Set<string>();
  limit = 4;
  decoded = 0;
  decodeMs = 0;
  slow = false;
  private latency = 0;
  refresh = () => {};
  cancel() {
    for (const slot of this.slots) slot.abort?.abort();
  }
  update(requests: Request[], playing: boolean) {
    const wanted = (this.wanted = new Map(requests.map((r) => [r.key, r])));
    this.limit = requests.some(
      (r) => Math.max(r.media.width ?? 0, r.media.height ?? 0) > 3000,
    )
      ? 2
      : 4;
    this.slow = requests.length > this.limit || this.latency > 70;
    if (this.slow)
      for (const r of wanted.values())
        if (r.priority < 4)
          r.edge = Math.min(r.edge, requests.length > 12 ? 240 : 480);
    for (const [key, f] of this.cache)
      if (!wanted.has(key)) {
        f.bitmap.close();
        this.cache.delete(key);
      }
    for (const key of this.failed)
      if (!wanted.has(key)) this.failed.delete(key);
    for (const [i, s] of this.slots.entries()) {
      const r = s.job && wanted.get(s.job.key);
      if (
        i >= this.limit ||
        (!r && s.job) ||
        (r && s.job && !playing && r.time !== s.job.time)
      )
        s.abort?.abort();
      if (
        !s.job &&
        (i >= this.limit ||
          !requests.some((r) => r.media.file === s.reader.file))
      )
        s.reader.close();
    }
    // Keep the hero and the largest foreground shot resident. The remaining
    // slots rotate by age, so distant cards cannot starve behind nearby ones.
    const resident =
      playing && requests.length > this.limit
        ? [...wanted.values()]
            .filter(
              (r) => r.priority >= 0 && r.media.clip?.behavior !== "Freeze",
            )
            .sort((a, b) => b.priority - a.priority)
            .slice(0, this.limit / 2)
        : [];
    const now = performance.now();
    const score = (r: Request) =>
      (resident.includes(r) ? 20 : 0) +
      r.priority +
      (now - (this.cache.get(r.key)?.stamp ?? now - 500)) / 100;
    const pending = [...wanted.values()]
      .filter((r) => {
        const f = this.cache.get(r.key);
        return (
          !this.failed.has(r.key) &&
          !this.slots.some((s) => s.job?.key === r.key) &&
          (!f ||
            f.edge < r.edge ||
            Math.abs(r.time - f.time) >
              (playing ? (this.slow && r.priority < 4 ? 0.075 : 0.033) : 0))
        );
      })
      .sort((a, b) => score(b) - score(a));
    for (const job of pending) {
      const free = this.slots
        .slice(0, this.limit)
        .filter(
          (s) =>
            !s.job &&
            (s.reader.file === job.media.file ||
              !resident.some((r) => r.media.file === s.reader.file)),
        );
      let slot = free.find((s) => s.reader.file === job.media.file) ?? free[0];
      if (!slot) {
        if (this.slots.length >= this.limit) continue;
        slot = { reader: new Reader() };
        this.slots.push(slot);
      }
      slot.job = job;
      slot.abort = new AbortController();
      void this.fetch(slot, job, slot.abort.signal);
    }
  }
  private async fetch(slot: Slot, r: Request, signal: AbortSignal) {
    try {
      const start = performance.now();
      const bitmap = await slot.reader.read(
        r.media.file!,
        r.time,
        r.edge,
        signal,
      );
      if (signal.aborted) {
        bitmap.close();
        return;
      }
      const elapsed = performance.now() - start;
      this.decoded++;
      this.decodeMs += elapsed;
      this.latency = this.latency * 0.9 + elapsed * 0.1;
      this.cache.get(r.key)?.bitmap.close();
      this.cache.set(r.key, {
        bitmap,
        time: r.time,
        edge: r.edge,
        stamp: performance.now(),
      });
    } catch {
      slot.reader.close();
      if (!signal.aborted) this.failed.add(r.key);
    } finally {
      slot.job = undefined;
      slot.abort = undefined;
      this.refresh();
    }
  }
  dispose() {
    this.refresh = () => {};
    for (const s of this.slots) {
      s.abort?.abort();
      s.reader.close();
    }
    for (const f of this.cache.values()) f.bitmap.close();
    this.cache.clear();
    this.slots = [];
    this.wanted.clear();
    this.failed.clear();
  }
}
// Offline requests own their frames. A native seek is the compatibility path
// where the container or codec isn't available through WebCodecs.
export async function exactFrame(r: Request, signal: AbortSignal) {
  const file = r.media.file!;
  if (typeof VideoDecoder !== "undefined") {
    const { Input, BlobSource, ALL_FORMATS, VideoSampleSink } =
      await import("mediabunny");
    const input = new Input({
      source: new BlobSource(file),
      formats: ALL_FORMATS,
    });
    try {
      const track = await input.getPrimaryVideoTrack();
      if (track && (await track.canDecode())) {
        const sample = await new VideoSampleSink(track).getSample(
          (await track.getFirstTimestamp()) + Math.round(r.time * 1e6) / 1e6,
        );
        if (sample)
          try {
            signal.throwIfAborted();
            const c = new OffscreenCanvas(
              sample.displayWidth,
              sample.displayHeight,
            );
            sample.draw(c.getContext("2d")!, 0, 0, c.width, c.height);
            return c.transferToImageBitmap();
          } finally {
            sample.close();
          }
      }
    } catch {
      signal.throwIfAborted();
    } finally {
      input.dispose();
    }
  }
  const reader = new Reader();
  try {
    return await reader.read(file, r.time, Infinity, signal);
  } finally {
    reader.close();
  }
}
