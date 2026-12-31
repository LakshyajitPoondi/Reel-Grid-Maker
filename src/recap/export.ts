import { execute } from "../export/run";
import { prepare } from "../export/sound";
import type { Settings } from "../export/settings";
import { Reader, type Memory } from "./media";
import type { YearRecapProject } from "./scene";

export async function exportRecap(
  p: YearRecapProject,
  s: Settings,
  signal: AbortSignal,
  report: (stage: string, count: number) => void,
) {
  signal.throwIfAborted();
  report("Preparing media", 0);
  const pcm =
    s.audioRate && p.sound && p.audio && !p.audio.muted
      ? prepare(p.sound.buffer, p.audio, s)
      : undefined;
  const snapshot = (m: Memory) => ({
    ...m,
    thumb: "",
    bitmap: m.file ? undefined : m.bitmap,
  });
  const project = {
    ...p,
    sound: undefined,
    heroSound: undefined,
    photos: p.photos.map(snapshot),
    hero: p.hero && snapshot(p.hero),
  };
  const stop = new AbortController();
  const reader = new Reader();
  try {
    return await execute(
      new Worker(new URL("./export.worker.ts", import.meta.url), {
        type: "module",
      }),
      { project, settings: s, pcm },
      signal,
      report,
      ({ file, time, edge }) => reader.read(file, time, edge, stop.signal),
    );
  } finally {
    stop.abort();
    reader.close();
  }
}
