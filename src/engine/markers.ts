import type { Track } from "./audio.ts";
export type Marker = { time: number; kind: "generated" | "detected" | "user" };
export function markers(a: Track, bpm: number): Marker[] {
  if (a.edits) return a.edits;
  if (a.auto && a.detected)
    return a.detected.markers.map((time) => ({ time, kind: "detected" }));
  const step = 60 / bpm,
    first = (a.anchor ?? 0) % step;
  return Array.from(
    { length: Math.max(0, Math.ceil((a.duration - first) / step)) },
    (_, i) => ({ time: first + i * step, kind: "generated" }),
  );
}
export function modify(
  list: Marker[],
  index: number,
  time: number | null,
  duration: number,
) {
  const next = list.filter((_, i) => i !== index);
  if (time === null) return next;
  if (
    !Number.isFinite(time) ||
    time < 0 ||
    time > duration ||
    next.some((m) => Math.abs(m.time - time) < 0.005)
  )
    return list;
  return [...next, { time, kind: "user" as const }].sort(
    (a, b) => a.time - b.time,
  );
}
export function onset(a: Track, time: number) {
  if (!a.peaks) return time;
  const step = a.duration / a.peaks.length;
  let best = 0.08,
    result = time;
  for (
    let i = Math.max(1, Math.ceil((time - 0.08) / step));
    i <= Math.min(a.peaks.length - 1, (time + 0.08) / step);
    i++
  ) {
    const rise = a.peaks[i] - a.peaks[i - 1];
    if (rise > best) {
      best = rise;
      result = i * step;
    }
  }
  return result;
}
