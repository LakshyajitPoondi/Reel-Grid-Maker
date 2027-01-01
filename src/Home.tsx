import { Pause, Play } from "lucide-react";
import { useRef, useState } from "react";
import { link } from "./navigate";
// Keep the media paths literal: offline.mjs inlines them.
export const templates = [
  {
    id: "year-recap",
    label: "Year recap",
    media: "Photos and clips",
    video: "/previews/year-recap.mp4",
    poster: "/previews/year-recap.jpg",
  },
  {
    id: "grid",
    label: "Grid reel maker",
    media: "Photos",
    video: "/previews/grid.mp4",
    poster: "/previews/grid.jpg",
  },
];
export function Home() {
  const gallery = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  function toggle() {
    for (const video of gallery.current!.querySelectorAll("video"))
      if (playing) video.pause();
      else void video.play().catch(() => {});
    setPlaying(!playing);
  }
  return (
    <div className="home">
      <nav aria-label="Templates">
        <a className="wordmark" {...link("/")}>
          Template Studio
        </a>
        {templates.map((t) => (
          <a key={t.id} {...link("/" + t.id)}>
            {t.label}
          </a>
        ))}
        <button
          title={playing ? "Pause previews" : "Play previews"}
          aria-label={playing ? "Pause previews" : "Play previews"}
          onClick={toggle}
        >
          {playing ? <Pause /> : <Play />}
        </button>
      </nav>
      <header>
        <h1>Make a reel</h1>
        <p>
          Pick one and add your photos or clips
          <br />
          Everything stays on your device
        </p>
      </header>
      <div className="gallery" ref={gallery}>
        {templates.map((t) => (
          <a className="tile" key={t.id} {...link("/" + t.id)}>
            <video
              src={t.video}
              poster={t.poster}
              autoPlay={playing}
              muted
              loop
              playsInline
              disablePictureInPicture
              aria-hidden
              tabIndex={-1}
            />
            <h2>{t.label}</h2>
            <p>{t.media}</p>
          </a>
        ))}
      </div>
    </div>
  );
}
