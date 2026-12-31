import { Help } from "./Help";
import {
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  CircleUserRound,
  Music2,
  House,
  Search,
  SquarePlus,
  Clapperboard,
  Smartphone,
  RectangleHorizontal,
} from "lucide-react";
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
const views = ["Standard", "Phone"] as const;
function Social() {
  return (
    <div className="social" aria-hidden="true">
      <strong>Reels</strong>
      <div className="rail">
        <Heart />
        <MessageCircle />
        <Send />
        <Bookmark />
      </div>
      <div className="caption">
        <b>
          <CircleUserRound />
          lxy_visuals
        </b>
        Moments in motion
        <span>
          <Music2 />
          Original audio
        </span>
      </div>
      <div className="dock">
        <House />
        <Search />
        <SquarePlus />
        <Clapperboard />
        <CircleUserRound />
      </div>
    </div>
  );
}
export function Preview({ add, busy }: { add: () => void; busy: boolean }) {
  const { format, timing, photos } = useProject();
  return (
    <TemplatePreview
      {...{ format, add, busy }}
      count={photos.length}
      loop={timing.loop}
      toggleLoop={() => update({ timing: { ...timing, loop: !timing.loop } })}
      connect={playback}
    />
  );
}
export function TemplatePreview({
  format,
  add,
  busy,
  count,
  loop,
  toggleLoop,
  connect,
}: {
  format: keyof typeof formats;
  add?: () => void;
  busy?: boolean;
  count: number;
  loop: boolean;
  toggleLoop: () => void;
  connect: typeof playback;
}) {
  const [view, setView] = useState<(typeof views)[number]>("Standard");
  const [wide, widen] = useState(false);
  const [social, toggleSocial] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    bar = useRef<HTMLInputElement>(null),
    time = useRef<HTMLOutputElement>(null);
  const player = useRef<ReturnType<typeof playback> | null>(null);
  const [playing, status] = useState(false),
    [large, expand] = useState(false);

  const [w, h] = formats[format];
  useLayoutEffect(() => {
    const controls = connect(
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
      if (e.key === "Escape") {
        widen(false);
        expand(false);
      }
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
    if (connect === playback)
      window.addEventListener("photo-seek", selectPhoto);
    return () => {
      controls.dispose();
      window.removeEventListener("toggle-play", controls.toggle);
      window.removeEventListener("keydown", keys);
      window.removeEventListener("photo-seek", selectPhoto);
    };
  }, [connect]);
  return (
    <main
      style={{ "--ratio": w / h } as React.CSSProperties}
      data-view={view}
      data-wide={wide}
      className={large ? "large" : ""}
    >
      <div className="viewerBar">
        <div className="choices" role="group" aria-label="Viewer mode">
          {views.map((name) => {
            const Icon = name === "Phone" ? Smartphone : RectangleHorizontal;
            return (
              <button
                key={name}
                data-help={name}
                aria-pressed={view === name && !wide}
                onClick={() => {
                  widen(false);
                  setView(name);
                  if (name !== "Phone") toggleSocial(false);
                }}
              >
                <Icon aria-hidden />
                {!add && name === "Standard" ? "Compact" : name}
              </button>
            );
          })}
          {!add && (
            <button
              aria-pressed={wide}
              onClick={() => {
                setView("Standard");
                toggleSocial(false);
                widen(!wide);
              }}
            >
              Expanded
            </button>
          )}
        </div>
        <div className="withHelp">
          <label className="toggle" data-help="Insta UI">
            Insta UI
            <input
              type="checkbox"
              checked={social}
              onChange={() => {
                widen(false);
                setView("Phone");
                toggleSocial(!social);
              }}
            />
          </label>
          <Help name="Insta UI" />
        </div>
        <small>
          {count} {add ? "photos" : "memories"}
        </small>
      </div>
      <div className="stage">
        <div className="screen">
          <canvas
            aria-label="Reel preview"
            ref={canvas}
            style={{ aspectRatio: w / h }}
          />
          {social && <Social />}
        </div>
        {add && !count && (
          <button className="empty" onClick={add} disabled={busy}>
            {busy
              ? "Loading photos…"
              : "Drop 5–20 photos here or click to browse"}
          </button>
        )}
      </div>
      <footer inert={!!add && !count}>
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
          <button title="Loop" aria-pressed={loop} onClick={toggleLoop}>
            <Repeat />
          </button>
          <output ref={time} />
          <small>
            {count} {add ? "photos" : "memories"}
          </small>
          <button
            title={large ? "Exit expanded view" : "Expand preview"}
            aria-label={large ? "Exit fullscreen" : "Fullscreen"}
            onClick={() => expand(!large)}
          >
            {large ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </footer>
    </main>
  );
}
