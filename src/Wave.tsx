import { useLayoutEffect, useRef, useState } from "react";
import { playhead, transport } from "./engine/playback";
import { beatMap, timing } from "./engine/timing";
import { useProject } from "./store";
import type { Track } from "./engine/audio";

export function Wave({ track: a }: { track: Track }) {
  const p = useProject(),
    canvas = useRef<HTMLCanvasElement>(null),
    cursor = useRef<HTMLDivElement>(null);
  const [zoom, set] = useState(false);
  const { total } = timing(p);
  const left = zoom ? a.start : 0,
    right = zoom ? Math.min(a.end, a.start + total) || a.end : a.duration;
  const span = right > left ? right - left : a.end - a.start;
  useLayoutEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext("2d")!;
    function draw() {
      const w = (el.width = Math.round(el.clientWidth * devicePixelRatio)),
        h = (el.height = Math.round(66 * devicePixelRatio));
      const x = (s: number) => (w * (s - left)) / span;
      ctx.fillStyle = "#303034";
      ctx.fillRect(x(a.start), 0, x(a.end) - x(a.start), h);
      ctx.fillStyle = "#48484e";
      ctx.fillRect(
        x(a.start),
        0,
        x(Math.min(a.end, a.start + total)) - x(a.start),
        h,
      );
      const peaks = a.peaks;
      if (peaks) {
        ctx.fillStyle = "#cacace";
        const scale = peaks.length / a.duration;
        for (let i = 0; i < w; i++) {
          let level = 0;
          for (
            let j = Math.floor((left + (i * span) / w) * scale);
            j < Math.ceil((left + ((i + 1) * span) / w) * scale);
            j++
          )
            level = Math.max(level, peaks[j] ?? 0);
          const size = Math.max(1, h * 0.7 * level);
          ctx.fillRect(i, (h - size) / 2, 1, size);
        }
      }
      if (p.timing.mode === "BPM") {
        const map = beatMap(p.timing.bpm, a);
        ctx.fillStyle = "white";
        let prev = -10;
        for (
          let n = map.ceiling(left - a.start);
          n <= map.ceiling(left + span - a.start);
          n++
        ) {
          const px = x(a.start + map.at(n));
          if (px - prev >= 3) {
            ctx.fillRect(px, 0, devicePixelRatio, 8 * devicePixelRatio);
            prev = px;
          }
        }
      }
    }
    function tick() {
      cursor.current!.style.left =
        Math.min(
          100,
          (100 * (Math.min(a.end, a.start + playhead) - left)) / span,
        ) + "%";
    }
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    tick();
    transport.addEventListener("tick", tick);
    return () => {
      observer.disconnect();
      transport.removeEventListener("tick", tick);
    };
  }, [p, left, span, a, total]);
  function scrub(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const t = left + (span * (e.clientX - rect.left)) / rect.width;
    transport.dispatchEvent(
      new CustomEvent("seek", {
        detail: Math.max(
          0,
          Math.min(total - 0.00001, a.end - a.start, t - a.start),
        ),
      }),
    );
  }
  return (
    <>
      <div className="wave">
        <canvas
          ref={canvas}
          aria-label="Soundtrack waveform"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            scrub(e);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e);
          }}
        />
        <div ref={cursor} />
      </div>
      <div className="soundrow">
        <small>Reel {total.toFixed(2)} s</small>
        <button disabled={!total} onClick={() => set(!zoom)}>
          {zoom ? "Full song" : "Zoom to reel"}
        </button>
      </div>
    </>
  );
}
