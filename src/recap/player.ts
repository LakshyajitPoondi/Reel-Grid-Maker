import { presets } from "./presets";
import { sourceTime } from "./media";
import { create } from "zustand";
import { formats } from "../project";
import { readClock } from "../engine/clock";
import type { playback } from "../engine/playback";
import { initial } from "./scene";
import { renderYearRecapFrame } from "./render";

import { PreviewPool } from "./frames";
import { loadFont } from "./fonts";
export const useRecap = create<typeof initial>(() => ({
  ...initial,
  ...presets["Memory Orbit"],
}));
export const historyState = create(() => ({ undo: false, redo: false }));
type State = typeof initial;
type Entry = Omit<State, "audio" | "sound" | "heroSound" | "loop"> & {
  track?: Pick<
    NonNullable<State["audio"]>,
    "id" | "start" | "end" | "volume" | "muted"
  >;
};
const past: Entry[] = [],
  future: Entry[] = [];
function snapshot({ audio, sound, heroSound, loop, ...entry }: State) {
  return {
    ...entry,
    track: audio && {
      id: audio.id,
      start: audio.start,
      end: audio.end,
      volume: audio.volume,
      muted: audio.muted,
    },
  };
}
let previous = "",
  last = 0,
  restoring = false;
function cleanup(discarded: Entry[]) {
  const media = (p: Entry) =>
    [...p.photos, ...(p.hero ? [p.hero] : [])].map((m) => m.bitmap);
  const live = new Set(
    [...past, ...future, useRecap.getState()].flatMap(media),
  );
  for (const bitmap of new Set(discarded.flatMap(media)))
    if (!live.has(bitmap)) bitmap.close();
  historyState.setState({ undo: !!past.length, redo: !!future.length });
}
useRecap.subscribe((next, old) => {
  if (restoring) return;
  const state = snapshot(old);
  const keys = (Object.keys(state) as (keyof Entry)[]).filter((k) =>
    k === "track"
      ? old.audio?.id === next.audio?.id &&
        JSON.stringify(state.track) !== JSON.stringify(snapshot(next).track)
      : state[k] !== next[k],
  );
  if (!keys.length) return;
  const key =
    keys.join() +
    ":" +
    next.photos.map((m) => m.id).join() +
    ":" +
    next.hero?.id;
  const now = performance.now();
  if (key !== previous || now - last > 400) past.push(state);
  previous = key;
  last = now;
  const discarded = future.splice(0);
  // Limit undo-only textures independently of the current project.
  const seen = new Set(next.photos.map((m) => m.bitmap));
  if (next.hero) seen.add(next.hero.bitmap);
  let bytes = 0;
  for (let i = past.length - 1; i >= 0; i--) {
    const entry = past[i];
    for (const m of [...entry.photos, entry.hero])
      if (m && !seen.has(m.bitmap)) {
        seen.add(m.bitmap);
        bytes += m.bitmap.width * m.bitmap.height * 4;
      }
    if (past.length - i > 35 || bytes > 180 * 1024 ** 2) {
      discarded.push(...past.splice(0, i + 1));
      break;
    }
  }
  cleanup(discarded);
});
export function restore(redo = false) {
  const entry = (redo ? future : past).pop();
  if (!entry) return;
  const current = useRecap.getState();
  (redo ? past : future).push(snapshot(current));
  restoring = true;
  previous = "";
  try {
    const { track, ...project } = entry;
    const audio =
      current.audio && track?.id === current.audio.id
        ? { ...current.audio, ...track }
        : current.audio;
    if (entry.hero?.id !== current.hero?.id && current.heroSound) {
      current.heroSound.gain.disconnect();
      void current.heroSound.ctx.close();
      useRecap.setState({ ...project, audio, heroSound: undefined });
    } else useRecap.setState({ ...project, audio });
  } finally {
    restoring = false;
    cleanup([]);
  }
}
export function resetHistory() {
  cleanup([...past.splice(0), ...future.splice(0)]);
}
export let pausePreview = () => {};
export let playhead = 5;
export let preview: PreviewPool | undefined;
export const events = new EventTarget();
export const notice = create(() => "");
export let jump = (t: number, play = false) => {};
export const connect: typeof playback = (canvas, report, status) => {
  const pool = (preview = new PreviewPool());
  const back = new OffscreenCanvas(1, 1);
  const display = canvas.getContext("2d")!;
  let revision = 0;
  let p = useRecap.getState(),
    offset = playhead,
    anchor = 0,
    playing = false,
    frame = 0,
    alive = true,
    nextCycle = Infinity;
  const sources = new Set<AudioBufferSourceNode>();
  const now = () =>
    p.sound?.ctx.currentTime ??
    p.heroSound?.ctx.currentTime ??
    performance.now() / 1000;
  function stop() {
    for (const s of sources) {
      s.stop();
      s.disconnect();
    }
    sources.clear();
    nextCycle = Infinity;
  }
  const low = () => (p.loop && p.region ? p.regionStart : 0);
  const high = () => (p.loop && p.region ? p.regionEnd : p.duration);
  function schedule(from: number, delay = 0) {
    if (p.loop && (p.sound || p.heroSound))
      nextCycle = now() + delay + high() - from;
    function start(
      sound: NonNullable<typeof p.sound>,
      at: number,
      end: number,
      rate = 1,
      loopStart?: number,
    ) {
      if (at >= end) return;
      const node = sound.ctx.createBufferSource();
      node.buffer = sound.buffer;
      node.playbackRate.value = rate;
      node.connect(sound.gain);
      if (loopStart !== undefined) {
        node.loop = true;
        node.loopStart = loopStart;
        node.loopEnd = end;
      }
      sources.add(node);
      node.onended = () => {
        node.disconnect();
        sources.delete(node);
      };
      const when = sound.ctx.currentTime + delay;
      node.start(when, at);
      node.stop(
        when +
          Math.min(
            high() - from,
            loopStart === undefined ? (end - at) / rate : Infinity,
          ),
      );
    }
    if (p.audio && p.sound) start(p.sound, p.audio.start + from, p.audio.end);
    const c = p.hero?.clip;
    if (p.heroSound && c && c.behavior !== "Freeze")
      start(
        p.heroSound,
        sourceTime(c, from),
        c.trimEnd,
        c.playbackRate,
        c.behavior === "Loop" ? c.trimStart : undefined,
      );
  }
  pool.refresh = () => {
    if (!playing && !frame) frame = requestAnimationFrame(paint);
  };
  function paint() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (playing) {
      playhead =
        low() +
        readClock(now(), anchor, offset - low(), high() - low(), p.loop);
      if (playhead >= p.duration) {
        playing = false;
        status(false);
        stop();
      } else if (now() >= nextCycle) schedule(playhead);
      else if (now() + 0.12 >= nextCycle) schedule(low(), nextCycle - now());
    }
    // Present only complete frames, including when the vertical wrapper awaits the scene.
    const version = ++revision;
    void renderYearRecapFrame(p, playhead, back, "preview", pool, playing).then(() => {
      if (alive && version === revision) display.drawImage(back, 0, 0);
    });
    notice.setState(
      pool.failed.size
        ? "Video decode failed. Replace the affected clip."
        : pool.slow
          ? "Reduced video preview · lower resolution or frame rate."
          : "",
    );
    events.dispatchEvent(new Event("tick"));
    report(playhead, p.duration);
    if (playing) frame = requestAnimationFrame(paint);
  }
  function seek(t: number) {
    pool.cancel();
    stop();
    offset = playhead =
      playing && p.loop && p.region && (t < low() || t >= high())
        ? low()
        : Math.max(0, Math.min(p.duration, t));
    anchor = now();
    if (playing) {
      for (const s of [p.sound, p.heroSound])
        if (s && s.ctx.state !== "running") void s.ctx.resume().catch(pause);
      schedule(offset);
    }
    paint();
  }
  function pause() {
    playing = false;
    status(false);
    stop();
    paint();
  }
  function sync() {
    const next = useRecap.getState();
    const restart =
      next.sound !== p.sound ||
      next.heroSound !== p.heroSound ||
      next.hero?.clip !== p.hero?.clip ||
      next.duration !== p.duration ||
      next.loop !== p.loop ||
      next.region !== p.region ||
      next.regionStart !== p.regionStart ||
      next.regionEnd !== p.regionEnd ||
      next.audio?.start !== p.audio?.start ||
      next.audio?.end !== p.audio?.end;
    const [w, h] = formats[next.framed ? "9:16" : next.format];
    if (back.width !== w / 2 || back.height !== h / 2) {
      back.width = canvas.width = w / 2;
      back.height = canvas.height = h / 2;
    }
    const time =
      next.sound !== p.sound ? 0 : (playhead * next.duration) / p.duration;
    p = next;
    if (p.sound && p.audio)
      p.sound.gain.gain.setTargetAtTime(
        p.audio.muted ? 0 : p.audio.volume,
        now(),
        0.005,
      );
    if (restart) seek(time);
    else paint();
  }
  pausePreview = pause;
  let face = "";
  function font() {
    const name = useRecap.getState().font;
    if (name === face) return;
    face = name;
    loadFont(name).then(
      () => {
        if (alive && !playing) paint();
      },
      () => {},
    );
  }
  font();
  sync();
  const unwatch = useRecap.subscribe(font);
  const unsubscribe = useRecap.subscribe(sync);
  document.fonts.ready.then(() => {
    if (alive) paint();
  });
  jump = (t, play = false) => {
    if (play) {
      playing = true;
      status(true);
    }
    seek(t);
  };
  return {
    seek,
    pause,
    toggle() {
      if (playing) return pause();
      jump(playhead >= p.duration ? 0 : playhead, true);
    },
    dispose() {
      alive = false;
      pausePreview = () => {};
      playing = false;
      stop();
      pool.dispose();
      preview = undefined;
      unsubscribe();
      unwatch();
      cancelAnimationFrame(frame);
      back.width = back.height = 1;
      canvas.width = 0;
      jump = () => {};
    },
  };
};
