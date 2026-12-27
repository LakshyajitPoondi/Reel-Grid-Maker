import { useLayoutEffect, useRef, useState } from "react";
import {
  Pause,
  Play,
  RotateCcw,
  Repeat,
  Maximize,
  Minimize,
} from "lucide-react";
import { useProject, update } from "./store";
import { formats } from "./project";
import { playback } from "./engine/playback";
function stamp(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return (
    String(minutes).padStart(2, "0") +
    ":" +
    (seconds % 60).toFixed(2).padStart(5, "0")
  );
}
export function Preview({ add, busy }: { add: () => void; busy: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    bar = useRef<HTMLInputElement>(null),
    time = useRef<HTMLOutputElement>(null);
  const player = useRef<ReturnType<typeof playback> | null>(null);
  const [playing, status] = useState(false),
    [large, expand] = useState(false);
  const { format, timing, photos } = useProject();
  const [w, h] = formats[format];
  useLayoutEffect(() => {
    const controls = playback(
      canvas.current!,
      (t, total) => {
        bar.current!.max = String(total);
        bar.current!.value = String(t);
        bar.current!.style.setProperty(
          "--fill",
          (total ? (t / total) * 100 : 0) + "%",
        );
        time.current!.textContent = stamp(t) + " / " + stamp(total);
      },
      status,
    );
    player.current = controls;
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") expand(false);
      if (e.code === "Space" && e.target === document.body) {
        e.preventDefault();
        controls.toggle();
      }
    }
    window.addEventListener("keydown", keys);
    window.addEventListener("toggle-play", controls.toggle);
    function selectPhoto(event: Event) {
      controls.pause();
      controls.seek((event as CustomEvent<number>).detail);
    }
    window.addEventListener("photo-seek", selectPhoto);
    return () => {
      controls.dispose();
      window.removeEventListener("toggle-play", controls.toggle);
      window.removeEventListener("keydown", keys);
      window.removeEventListener("photo-seek", selectPhoto);
    };
  }, []);
  return (
    <main
      style={{ "--frame": (100 * h) / w + "vw" } as React.CSSProperties}
      className={large ? "large" : ""}
    >
      <div className="info">
        <span>Preview</span>
        <span>{photos.length} photos</span>
        <button
          title={large ? "Exit expanded view" : "Expand preview"}
          onClick={() => expand(!large)}
        >
          {large ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <div className="stage">
        <canvas
          aria-label="Reel preview"
          ref={canvas}
          style={{ width: "min(100cqw, " + (100 * w) / h + "cqh)" }}
        />
        {!photos.length && (
          <button className="empty" onClick={add} disabled={busy}>
            {busy
              ? "Loading photos…"
              : "Drop 5–20 photos here or click to browse"}
          </button>
        )}
      </div>
      <footer inert={!photos.length}>
        <input
          aria-label="Timeline"
          type="range"
          ref={bar}
          min="0"
          step="any"
          onInput={(e) => player.current?.seek(+e.currentTarget.value)}
        />
        <div className="transport">
          <button title="Restart" onClick={() => player.current?.seek(0)}>
            <RotateCcw />
          </button>
          <button
            className="play"
            title={playing ? "Pause" : "Play"}
            onClick={() => player.current?.toggle()}
          >
            {playing ? <Pause fill="black" /> : <Play fill="black" />}
          </button>
          <button
            title="Loop"
            aria-pressed={timing.loop}
            onClick={() =>
              update({ timing: { ...timing, loop: !timing.loop } })
            }
          >
            <Repeat />
          </button>
          <output ref={time} />
        </div>
      </footer>
    </main>
  );
}
