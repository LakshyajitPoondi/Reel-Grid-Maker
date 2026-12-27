import { cut } from "./editorial.ts";
import { resolve } from "./motion.ts";
import type { Project } from "../project.ts";

import type { Track } from "./audio.ts";
export const interval = (bpm: number) => 60 / bpm;
export function beatMap(bpm: number, a?: Track) {
  const markers = a?.edits
    ? a.edits.map((m) => m.time)
    : a?.auto && a.detected && a.detected.markers.length >= 2
      ? a.detected.markers
      : [];
  const step = interval(bpm),
    origin =
      (!a?.auto && !a?.edits ? (a?.anchor ?? 0) : 0) +
      (a?.offset ?? 0) -
      (a?.start ?? 0);
  // Integer positions are beats. Interpolate locally and extrapolate outside the track.
  function at(n: number) {
    const i = Math.floor(n);
    if (!markers.length) return origin + n * step;
    if (i < 0) return origin + markers[0] + n * step;
    if (i >= markers.length - 1)
      return origin + markers.at(-1)! + (n - markers.length + 1) * step;
    return origin + markers[i] + (n - i) * (markers[i + 1] - markers[i]);
  }
  function ceiling(time: number) {
    let lo = 0,
      hi = markers.length;
    if (!hi || time <= at(0) + 1e-8)
      return Math.ceil((time - at(0)) / step - 1e-8);
    if (time > at(hi - 1))
      return hi - 1 + Math.ceil((time - at(hi - 1)) / step - 1e-8);
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (at(mid) < time - 1e-8) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  return { at, ceiling };
}
export function timing(p: Project) {
  const { timing: t, photos, grid, audio } = p;
  const batchMode = t.mode === "BPM" && t.byTiles;
  const count = grid.rows * grid.cols;
  const stride = Math.max(1, 1 / t.tiles) / t.subdivision;
  const beats = batchMode
    ? Math.ceil(count / Math.max(1, t.tiles)) * stride
    : t.beats;
  const map = beatMap(t.bpm, audio);
  const synced = !!audio && t.mode === "BPM";
  if (p.engine && !batchMode && photos.length) {
    const fps = p.output.fps,
      n = photos.length,
      bpm = t.mode === "BPM";
    // Find the closest beat to the trim point before applying the signed offset.
    const offset = audio?.offset ?? 0;
    const right = map.ceiling(offset);
    let origin =
      map.at(right) - offset < offset - map.at(right - 1) ? right : right - 1;
    // Shift by whole photo groups, keeping irregular markers on their real timestamps.
    if (bpm) {
      for (let k = 0; k < 100; k++) {
        const here = Math.abs(map.at(origin)),
          next = origin + (map.at(origin) > 0 ? -beats : beats);
        if (Math.abs(map.at(next)) >= here) break;
        origin = next;
      }
    }
    const at = (i: number) =>
      bpm ? map.at(origin + i * beats) : i * t.duration;
    const period = (at(n) - at(0)) / n;
    const frame = (i: number) => Math.round(at(i) * fps);
    const length = Math.max(
      n,
      Math.round((at(n) - (t.loop ? at(0) : 0)) * fps),
    );
    const total = length / fps;
    let previous = 0;
    const scenes = photos.map((_, i) => {
      const c = cut(p, i),
        beat = origin + (i + 1) * beats;
      const center = frame(i + 1);
      const before = center - frame(i);
      const after =
        i === n - 1 ? frame(1) + length - center : frame(i + 2) - center;
      const available = Math.max(1, Math.min(before, after));
      const duration = Math.max(
        1,
        Math.min(
          available,
          Math.round(c.seconds ? c.seconds * fps : available * c.ratio),
        ),
      );
      const hold = !t.loop && i === n - 1;
      const start = hold ? total : (center - Math.floor(duration / 2)) / fps;
      const end = hold
        ? total
        : (center - Math.floor(duration / 2) + duration) / fps;
      const begin = previous;
      previous = end;
      return {
        begin,
        start,
        end,
        beat,
        batchMode,
        synced,
        beats,
        stride,
        ...resolve(p, i),
        t,
      };
    });
    if (t.loop) scenes[0].begin = scenes[n - 1].end - total;
    return {
      duration: scenes[0].end - scenes[0].start,
      span: period,
      total,
      batchMode,
      scenes,
      map,
      synced,
      beats,
      stride,
    };
  }
  let total = 0;
  const scenes = Array.from(photos, (_, i) => {
    const { timing: t, animation, pattern } = resolve(p, i);
    const synced = !!audio && t.mode === "BPM",
      batchMode = t.mode === "BPM" && t.byTiles,
      stride = Math.max(1, 1 / t.tiles) / t.subdivision;
    const beats = batchMode
      ? Math.ceil(count / Math.max(1, t.tiles)) * stride
      : t.beats;
    const begin = total;
    // Choose the first musical beat before applying phase correction. Otherwise
    // a small negative offset at an exact beat delays the reveal by almost a beat.
    const beat =
      i === 0
        ? Math.max(map.ceiling(0), map.ceiling(t.hold + (audio?.offset ?? 0)))
        : map.ceiling(begin + t.hold);
    const start = synced ? map.at(beat) : begin + t.hold;
    const end = synced
      ? map.at(beat + beats)
      : start + (t.mode === "Fixed" ? t.duration : beats * interval(t.bpm));
    total = !t.loop && i === photos.length - 1 ? begin + t.hold : end;
    return {
      begin,
      start,
      end,
      beat,
      batchMode,
      synced,
      beats,
      stride,
      animation,
      pattern,
      t,
    };
  });
  const duration = scenes.length ? scenes[0].end - scenes[0].start : t.duration;
  return {
    duration,
    span: (scenes[0]?.t.hold ?? t.hold) + duration,
    total,
    batchMode,
    scenes,
    map,
    synced,
    beats,
    stride,
  };
}
export function cues(
  groups: number[][],
  project: Project,
  index = 0,
  plan = timing(project),
) {
  const { scenes, map } = plan;
  const scene = scenes[index];
  const { batchMode, synced, beats, stride } = scene ?? plan;
  const { animation, timing: t, pattern } = resolve(project, index);
  const duration = scene ? scene.end - scene.start : plan.duration;
  let batches = groups;
  if (batchMode || (animation.size && pattern !== "Custom")) {
    const ids = groups.flat(),
      size = batchMode ? Math.max(1, t.tiles) : animation.size;
    batches = [];
    for (let i = 0; i < ids.length; i += size)
      batches.push(ids.slice(i, i + size));
  }
  let fade = Math.min(
    duration,
    animation.effect !== "Hard cut" ? animation.length : t.fade ? 0.12 : 0,
  );
  const starts: number[] = [];
  batches.forEach((group, i) => {
    const start =
      t.mode === "Fixed" && animation.delay
        ? i * Math.min(animation.delay, (duration - fade) / batches.length)
        : synced
          ? map.at(
              scene.beat +
                (batchMode ? i * stride : (i * beats) / batches.length),
            ) - scene.start
          : ((i + 0.5) * (duration - (batchMode ? 0 : fade))) / batches.length;
    if (synced) fade = Math.min(fade, duration - start);
    for (const id of group) starts[id] = start;
  });
  return {
    starts,
    fade: batchMode ? Math.min(fade, duration / (2 * batches.length)) : fade,
  };
}
export function position(seconds: number, total: number, loop: boolean) {
  if (total <= 0 || seconds <= 0) return 0;
  return loop ? seconds % total : Math.min(seconds, total);
}

export function frameAt(
  p: Project,
  plan: ReturnType<typeof timing>,
  time: number,
) {
  const fps = p.output.fps;
  const stepped = p.engine && !plan.batchMode;
  const seconds = position(
    stepped ? Math.floor(time * fps + 1e-7) / fps : time,
    plan.total,
    p.timing.loop,
  );
  let local = seconds,
    index = 0;
  const { scenes, total } = plan;
  if (stepped && p.timing.loop) {
    if (local + 1e-8 < scenes[0].begin) local += total;
    else if (local >= scenes.at(-1)!.end - 1e-8) local -= total;
  }
  while (index + 1 < scenes.length && local + 1e-8 >= scenes[index + 1].begin)
    index++;
  return { seconds, index, elapsed: local - scenes[index].start };
}
