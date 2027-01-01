import { useState } from "react";
import { Field, Toggle } from "../Fields";
import { arrange, hasMontage, montagePlan } from "./scene";
import { pausePreview } from "./player";
import { useLayoutEffect, useRef } from "react";
import { events, playhead, jump, notice, useRecap } from "./player";
import { music, type YearRecapProject } from "./scene";
export function transition(p: YearRecapProject, t: number) {
  useRecap.setState({
    drop: Math.max(p.flight + 0.1, Math.min(p.end - 0.1, +t.toFixed(3))),
  });
}
export function Timeline({ advanced = false }: { advanced?: boolean }) {
  const [zoom, scale] = useState(1),
    [snap, toggle] = useState(false),
    [cut, select] = useState(-1);
  const set = useRecap.setState;
  const p = useRecap(),
    message = notice(),
    cursor = useRef<HTMLDivElement>(null),
    wave = useRef<HTMLCanvasElement>(null);
  const montage = hasMontage(p);
  const plan = montagePlan(p);
  const beats: number[] = [];
  if (advanced && p.sync !== "Seconds") {
    const map = music(p);
    for (let n = map.ceiling(0); map.at(n) < p.duration; n++)
      beats.push(map.at(n));
  }
  const markers = ["build", "flight", "drop", "end"] as const;
  const move = (i: number, t: number) => {
    const bounds = [0, p.build, p.flight, p.drop, p.end, p.duration];
    const n = snap ? music(p).nearest(t) : t;
    set({
      [markers[i]]: Math.max(
        bounds[i] + 0.1,
        Math.min(bounds[i + 2] - 0.1, +n.toFixed(3)),
      ),
    });
  };
  const step = (dir: number) => {
    pausePreview();
    jump((Math.round(playhead * p.fps) + dir) / p.fps);
  };
  const pct = (t: number) => (100 * t) / p.duration + "%";
  const phases: [[string, number], ...[string, number][]] = [
    ["Open", 0],
    ["Build", p.build],
    ["Flight", p.flight],
  ];
  if (montage) phases.push(["Cuts", p.drop]);
  phases.push(["End", p.end]);
  useLayoutEffect(() => {
    const c = wave.current!,
      ctx = c.getContext("2d")!;
    const w = (c.width = 1600),
      h = (c.height = 90);
    const a = p.audio,
      m = music(p);
    if (a?.peaks) {
      ctx.fillStyle = "#85858d";
      for (let x = 0; x < w; x++) {
        const t = a.start + (x * p.duration) / w;
        if (t >= a.end) break;
        const step = a.peaks.length / a.duration;
        let v = 0;
        for (let i = Math.floor(t * step); i < (t + p.duration / w) * step; i++)
          v = Math.max(v, a.peaks[i] ?? 0);
        ctx.fillRect(x, h / 2 - v * 36, 1, Math.max(1, v * 72));
      }
    }
    ctx.fillStyle = "white";
    if (!advanced && p.sync !== "Seconds")
      for (let n = m.ceiling(0); m.at(n) < p.duration; n++)
        ctx.fillRect((m.at(n) * w) / p.duration, 0, 2, 18);
    function tick() {
      cursor.current!.style.left = pct(playhead);
    }
    tick();
    events.addEventListener("tick", tick);
    return () => events.removeEventListener("tick", tick);
  }, [p, advanced]);
  return (
    <section className="sequence">
      {advanced && (
        <div className="timelineTools">
          <button onClick={() => step(-1)}>Previous frame</button>
          <button onClick={() => step(1)}>Next frame</button>
          <select
            aria-label="Timeline FPS"
            value={p.fps}
            onChange={(e) => set({ fps: +e.target.value })}
          >
            {[24, 25, 30, 50, 60].map((n) => (
              <option key={n} value={n}>
                {n} FPS
              </option>
            ))}
          </select>
          <select
            aria-label="Timeline zoom"
            value={zoom}
            onChange={(e) => scale(+e.target.value)}
          >
            {[1, 2, 4, 8].map((z) => (
              <option key={z} value={z}>
                {z}×
              </option>
            ))}
          </select>
          <Toggle label="Snap to beats" value={snap} set={toggle} />
          <Toggle
            label="Loop region"
            value={p.loop && p.region}
            set={(region) => set({ region, loop: region })}
          />
          {p.loop && p.region && (
            <>
              <Field
                label="In (s)"
                max={p.regionEnd - 0.1}
                step={0.01}
                value={p.regionStart}
                set={(regionStart) => set({ regionStart })}
              />
              <Field
                label="Out (s)"
                min={p.regionStart + 0.1}
                max={p.duration}
                step={0.01}
                value={p.regionEnd}
                set={(regionEnd) => set({ regionEnd })}
              />
            </>
          )}
        </div>
      )}
      <div style={{ overflowX: "auto" }}>
        <div
          style={{
            minWidth: advanced ? 720 : 0,
            width: zoom * 100 + "%",
            position: "relative",
          }}
        >
          <div className="row">
            {phases.map(([name, t], i) => (
              <button
                key={name}
                style={{ width: pct((phases[i + 1]?.[1] ?? p.duration) - t) }}
                title={name + " · " + t.toFixed(2) + "s"}
                onClick={() => jump(t)}
              >
                {advanced
                  ? (
                      {
                        Open: "Introduction",
                        Build: "Memory buildup",
                        Flight: "Perspective flight",
                        Cuts: "Rapid montage",
                        End: "Ending",
                      } as Record<string, string>
                    )[name]
                  : name}
              </button>
            ))}
          </div>
          {beats.length > 0 && (
            <div className="events beats" aria-label="Beat markers">
              {beats.map((t) => (
                <i key={t} style={{ left: pct(t) }} />
              ))}
            </div>
          )}
          <div className="track">
            <canvas
              aria-label="Soundtrack waveform"
              ref={wave}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                jump(
                  (p.duration * e.nativeEvent.offsetX) /
                    e.currentTarget.clientWidth,
                );
              }}
              onPointerMove={(e) => {
                if (e.buttons)
                  jump(
                    (p.duration * e.nativeEvent.offsetX) /
                      e.currentTarget.clientWidth,
                  );
              }}
            />
            <div className="cursor" ref={cursor} />
            {markers.map(
              (key, i) =>
                (advanced || key === "drop") &&
                (key !== "drop" || montage) && (
                  <button
                    key={key}
                    title={"Drag " + key + " start"}
                    style={{
                      left: pct(p[key]),
                      filter: key === "drop" ? "" : "grayscale(1)",
                    }}
                    onPointerDown={(e) =>
                      e.currentTarget.setPointerCapture(e.pointerId)
                    }
                    onPointerMove={(e) => {
                      if (e.buttons) {
                        const r = wave.current!.getBoundingClientRect();
                        move(i, (p.duration * (e.clientX - r.left)) / r.width);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowRight" || e.key === "ArrowLeft")
                        move(
                          i,
                          p[key] + (e.key === "ArrowRight" ? 1 : -1) / p.fps,
                        );
                    }}
                  />
                ),
            )}
          </div>
          {advanced && (
            <>
              <div className="events" aria-label="Memory events">
                <small>Memories</small>
                {arrange(p)
                  .filter((c) => c.spawnTime < (montage ? p.drop : p.end))
                  .map((c) => (
                    <button
                      key={c.mediaId}
                      style={{
                        left: pct(c.spawnTime),
                        width: pct(Math.min(0.09, c.revealDuration)),
                      }}
                      title={"Memory " + (c.mediaId + 1)}
                      onClick={() => jump(c.spawnTime)}
                    />
                  ))}
              </div>
              <div className="events" aria-label="Montage cuts">
                <small>Montage</small>
                {plan.map((c, i) => (
                  <button
                    key={i}
                    aria-pressed={cut === i}
                    style={{
                      left: pct(c.time),
                      width: pct((plan[i + 1]?.time ?? p.end) - c.time),
                    }}
                    title={"Cut " + (i + 1)}
                    onClick={() => {
                      pausePreview();
                      select(i);
                      jump(c.time);
                    }}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
              <div className="events" aria-label="Typography">
                {p.visible && (
                  <button
                    style={{
                      left: pct(p.titleIn),
                      width: pct(
                        Math.max(
                          0,
                          (montage && !p.bigTitle ? p.drop : p.end) -
                            p.titleIn,
                        ),
                      ),
                    }}
                    onClick={() => jump(p.titleIn)}
                  >
                    {p.title}
                  </button>
                )}
                {p.visible && p.ending.startsWith("Year") && (
                  <button
                    style={{ left: pct(p.end), width: pct(p.duration - p.end) }}
                    onClick={() => jump(p.end)}
                  >
                    {p.ending === "Year change" ? p.outro : p.title}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {advanced && plan[cut] && (
        <p>
          Cut {cut + 1} · {plan[cut].time.toFixed(3)}s ·{" "}
          {plan[cut].ids.map((id) => p.photos[id].name).join(" / ")}
        </p>
      )}
      <small>
        {p.duration}s{" "}
        {montage &&
          " · Montage at " +
            p.drop.toFixed(2) +
            "s · Drag the gold marker"}{" "}
        {message}
      </small>
    </section>
  );
}
