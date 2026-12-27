import { useProject } from "../store.ts";
import { renderFrame } from "./renderer.ts";
import { timing, position } from "./timing.ts";
import { currentSound } from "./audio.ts";
import { readClock, songTime } from "./clock.ts";
export const transport = new EventTarget();
export let playhead = 0;
import { formats } from "../project.ts";
export function playback(
  canvas: HTMLCanvasElement,
  report: (time: number, total: number) => void,
  status: (playing: boolean) => void,
) {
  let project = useProject.getState();
  let total = 0,
    offset = 0,
    anchor = 0,
    request = 0,
    playing = false;

  let sound = currentSound();
  const sources = new Set<AudioBufferSourceNode>();
  let nextCycle = Infinity;
  const now = () => sound?.ctx.currentTime ?? performance.now() / 1000;
  function clock() {
    return playing
      ? readClock(now(), anchor, offset, total, project.timing.loop)
      : offset;
  }
  function stop() {
    for (const source of sources) {
      source.stop();
      source.disconnect();
    }
    sources.clear();
    nextCycle = Infinity;
  }
  function schedule(at: number, from: number) {
    const a = project.audio;
    if (!sound || !a || !total) return;
    const end = Math.min(total, a.end - a.start);
    const loop = project.timing.loop && end === total;
    if (project.timing.loop && !loop) nextCycle = at + total - from;
    if (from >= end) return;
    const node = sound.ctx.createBufferSource();
    node.buffer = sound.buffer;
    node.connect(sound.gain);
    sources.add(node);
    node.onended = () => {
      sources.delete(node);
      node.disconnect();
    };
    const start = songTime(from, a.start, a.end);
    if (loop) {
      node.loop = true;
      node.loopStart = a.start;
      node.loopEnd = a.start + total;
      node.start(at, start);
    } else node.start(at, start, end - from);
  }
  function paint() {
    cancelAnimationFrame(request);
    const time = clock();
    if (playing && now() >= nextCycle) schedule(now(), time);
    else if (playing && now() + 0.1 >= nextCycle) schedule(nextCycle, 0);
    renderFrame(time, project, canvas);
    playhead = time;
    transport.dispatchEvent(new Event("tick"));
    report(time, total);
    if (playing && time >= total) {
      playing = false;
      offset = total;
      stop();
      status(false);
    }
    if (playing) request = requestAnimationFrame(paint);
  }
  function seek(time: number) {
    stop();
    offset = position(time, total, project.timing.loop);
    anchor = now();
    if (playing) schedule(anchor, offset);
    paint();
  }
  function toggle() {
    if (!total) return;
    const time = clock();
    playing = !playing;
    if (playing && sound && sound.ctx.state !== "running") {
      const active = sound;
      void active.ctx.resume().catch(() => {
        if (active === sound && playing) {
          toggle();
          transport.dispatchEvent(new Event("blocked"));
        }
      });
    }
    status(playing);
    seek(playing && time >= total ? 0 : time);
  }
  function sync() {
    const next = useProject.getState(),
      changed = next.audio?.id !== project.audio?.id;
    const reset =
      changed || next.photos[0]?.bitmap !== project.photos[0]?.bitmap;
    const time = clock(),
      plan = timing(next);
    const restart =
      reset ||
      total !== plan.total ||
      next.audio?.start !== project.audio?.start ||
      next.audio?.end !== project.audio?.end ||
      next.timing.loop !== project.timing.loop;
    const target = next.audio
      ? time
      : (time * plan.span) / timing(project).span;
    const volumeChanged =
      changed ||
      next.audio?.volume !== project.audio?.volume ||
      next.audio?.muted !== project.audio?.muted;
    if (changed || !plan.total) {
      playing = false;
      status(false);
    }
    project = next;
    total = plan.total;
    sound = currentSound();
    if (sound && next.audio && volumeChanged)
      sound.gain.gain.setTargetAtTime(
        next.audio.muted ? 0 : next.audio.volume,
        now(),
        0.005,
      );
    const [w, h] = formats[project.format];
    if (canvas.width !== w / 2 || canvas.height !== h / 2) {
      canvas.width = w / 2;
      canvas.height = h / 2;
    }
    if (restart || !next.audio) seek(reset ? 0 : target);
    else paint();
  }
  function scrub(e: Event) {
    seek((e as CustomEvent<number>).detail);
  }
  transport.addEventListener("seek", scrub);
  sync();
  const unsubscribe = useProject.subscribe(sync);
  return {
    seek,
    toggle,
    pause() {
      if (playing) toggle();
    },
    dispose() {
      unsubscribe();
      stop();
      transport.removeEventListener("seek", scrub);
      cancelAnimationFrame(request);
    },
  };
}
