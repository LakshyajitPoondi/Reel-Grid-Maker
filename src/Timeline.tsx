import { useLayoutEffect, useState, useRef, useEffect } from "react";
import { useProject, update } from "./store";
import { cut } from "./engine/editorial";
import { timing } from "./engine/timing";
import { transport, playhead } from "./engine/playback";
import { markers, modify, onset, type Marker } from "./engine/markers";
import { Field, Toggle, progressStyle } from "./Fields";

export function seek(t: number) {
  const p = useProject.getState();
  transport.dispatchEvent(
    new CustomEvent("seek", {
      detail: Math.max(
        0,
        Math.min(t, timing(p).total - (p.timing.loop ? 0.000001 : 0)),
      ),
    }),
  );
}
export function Timeline({
  select,
  index,
}: {
  select: (i: number) => void;
  index: number;
}) {
  const p = useProject(),
    a = p.audio,
    { scenes, total, map } = timing(p);
  const [zoom, Z] = useState(1),
    [full, F] = useState(false),
    [snap, S] = useState(false),
    [magnet, M] = useState(true),
    [shift, H] = useState(0);
  const [selected, choose] = useState<number | null>(null);
  const cursor = useRef<HTMLDivElement>(null),
    scroll = useRef<HTMLDivElement>(null);
  const list = a ? markers(a, p.timing.bpm) : [],
    offset = a?.offset ?? 0,
    start = a?.start ?? 0;
  const left = full ? -start : 0,
    span = Math.max(
      0.01,
      full && a ? Math.max(a.duration, total + start) : total,
    );
  const pct = (t: number) => (100 * (t - left)) / span + "%";
  const active = list.findIndex((m) => m.time === selected);
  function commit(edits: Marker[], time: number | null = null) {
    if (!a || edits === list || edits.length < Math.min(list.length, 2)) return;
    choose(time);
    update({ audio: { ...a, edits } });
  }
  function move(i: number, time: number | null) {
    if (a) commit(modify(list, i, time, a.duration), time);
  }
  function add() {
    move(-1, playhead + start - offset);
  }
  useLayoutEffect(() => {
    function tick() {
      if (cursor.current) cursor.current.style.left = pct(playhead);
    }
    tick();
    transport.addEventListener("tick", tick);
    return () => transport.removeEventListener("tick", tick);
  }, [left, span]);
  useEffect(() => {
    function clear(e: Event) {
      if (!(e.target as HTMLElement).closest(".timeline")) choose(null);
    }
    function keys(e: KeyboardEvent) {
      if (
        (e.target as HTMLElement).closest(
          "input,textarea,select,dialog,[contenteditable]",
        ) ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (e.key === "Escape") choose(null);
      if (e.key.toLowerCase() === "b") add();
      if (e.key === "Delete" && active >= 0) {
        e.preventDefault();
        move(active, null);
      }
    }
    window.addEventListener("pointerdown", clear);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("pointerdown", clear);
      window.removeEventListener("keydown", keys);
    };
  });
  const drag = useRef<{ type: string; time: number } | null>(null);
  function pointer(e: React.PointerEvent<HTMLDivElement>, down = false) {
    const el = e.currentTarget,
      rect = el.getBoundingClientRect(),
      t = left + ((e.clientX - rect.left) * span) / rect.width;
    if (down) {
      const target = e.target as HTMLElement;
      const type = target.dataset.drag ?? "seek",
        time = Number(target.dataset.time);
      drag.current = { type, time };
      choose(type === "beat" ? time : null);
      el.setPointerCapture(e.pointerId);
      if (type !== "seek") return;
    }
    const d = drag.current;
    if (!d) return;
    if (d.type === "beat" && a) {
      const v = t + start - offset,
        time = magnet ? onset(a, v + offset) - offset : v;
      const i = list.findIndex((m) => m.time === d.time);
      if (i < 0) return;
      const result = modify(list, i, time, a.duration);
      if (result !== list) {
        commit(result, time);
        d.time = time;
      }
    } else if (a && (d.type === "start" || d.type === "end")) {
      const value = Math.max(0, Math.min(a.duration, t + start));
      update({
        audio: {
          ...a,
          [d.type]:
            d.type === "start"
              ? Math.min(a.end - 0.001, value)
              : Math.max(a.start + 0.001, value),
        },
      });
    } else {
      const n = map.ceiling(t),
        near =
          Math.abs(map.at(n) - t) < Math.abs(map.at(n - 1) - t)
            ? map.at(n)
            : map.at(n - 1);
      seek(snap ? near : t);
    }
  }
  const bars = a?.peaks,
    points = bars
      ? Array.from(
          { length: Math.min(3000, Math.ceil(700 * zoom)) },
          (_, i) => {
            const count = Math.min(3000, Math.ceil(700 * zoom)),
              time = left + start + (span * i) / count;
            let peak = 0;
            if (time >= 0 && time < a!.duration)
              for (
                let j = Math.floor((time * bars.length) / a!.duration);
                j <
                Math.min(
                  bars.length,
                  ((time + span / count) * bars.length) / a!.duration,
                );
                j++
              )
                peak = Math.max(peak, bars[j]);
            return (
              "M" +
              (i / count) * 1000 +
              " " +
              (15 - peak * 14) +
              "v" +
              28 * peak
            );
          },
        ).join("")
      : "";
  return (
    <section className="timeline">
      <div className="row">
        <strong>Timeline</strong>
        <button
          title="Previous frame"
          onClick={() => seek(playhead - 1 / p.output.fps)}
        >
          −1f
        </button>
        <button
          title="Next frame"
          onClick={() => seek(playhead + 1 / p.output.fps)}
        >
          +1f
        </button>
        <Toggle label="Snap to beat" value={snap} set={S} />
        <input
          aria-label="Timeline zoom"
          type="range"
          min={1}
          max={24}
          step={0.5}
          value={zoom}
          style={progressStyle(zoom, 1, 24)}
          onChange={(e) => Z(+e.target.value)}
        />
        <Field
          label="Zoom (×)"
          min={1}
          max={24}
          step={0.5}
          value={zoom}
          set={Z}
        />
        <button
          onClick={() => {
            F(false);
            Z(1);
            scroll.current!.scrollLeft = 0;
          }}
        >
          Fit reel
        </button>
        {a && (
          <>
            <button
              aria-pressed={full}
              onClick={() => {
                F(!full);
                Z(1);
              }}
            >
              Full audio
            </button>
            <span className="legend">
              Detected · <em>Generated</em> · <b>Edited</b>
            </span>
            <button onClick={add}>+ Beat</button>
            <button
              disabled={active < 0 || list.length <= 2}
              onClick={() => move(active, null)}
            >
              Delete beat
            </button>
            {active >= 0 &&
              [-10, 10].map((n) => (
                <button
                  key={n}
                  onClick={() => move(active, selected! + n / 1000)}
                >
                  {n > 0 ? "+" : ""}
                  {n} ms
                </button>
              ))}
          </>
        )}
      </div>
      <div className="scroll" ref={scroll}>
        <div
          className="tracks"
          style={{ width: zoom * 100 + "%" }}
          onPointerDown={(e) => pointer(e, true)}
          onPointerMove={(e) => {
            if (elCaptured(e)) pointer(e);
          }}
          onLostPointerCapture={() => (drag.current = null)}
        >
          <div className="ruler">
            {Array.from({ length: 10 * zoom }, (_, i) => (
              <span key={i}>
                {(left + (span * i) / (10 * zoom)).toFixed(2)}
              </span>
            ))}
          </div>
          {a && (
            <>
              <div className="audioTrack">
                <div
                  style={{
                    left: pct(0),
                    width: (100 * (a.end - start)) / span + "%",
                  }}
                />
                <svg viewBox="0 0 1000 30" preserveAspectRatio="none">
                  <path d={points} stroke="#bbb" strokeWidth="1.5" />
                </svg>
                {(["start", "end"] as const).map((k) => (
                  <b
                    key={k}
                    title={"Drag " + k + " • " + a[k].toFixed(3) + " s"}
                    data-drag={k}
                    style={{ left: pct(a[k] - start) }}
                  />
                ))}
              </div>
              <div className="beats">
                {list.map(
                  ({ time, kind }) =>
                    time + offset - start >= left &&
                    time + offset - start <= left + span && (
                      <i
                        key={time}
                        data-time={time}
                        data-drag="beat"
                        className={kind + (time === selected ? " active" : "")}
                        style={{ left: pct(time + offset - start) }}
                        title={kind + " " + (time + offset).toFixed(3) + " s"}
                      />
                    ),
                )}
              </div>
            </>
          )}
          <div className="clips">
            {p.engine &&
              p.timing.loop &&
              !p.timing.byTiles &&
              scenes.length > 0 &&
              scenes[0].begin !== 0 &&
              (() => {
                const head = scenes[0].begin;
                const i = head > 0 ? scenes.length - 1 : 0;
                return (
                  <div
                    title="Loop continuation"
                    className={index === i ? "chosen" : ""}
                    style={{
                      left: pct(head > 0 ? 0 : total + head),
                      width: (Math.abs(head) * 100) / span + "%",
                    }}
                    onPointerDown={() => select(i)}
                  >
                    <img src={p.photos[i].thumb} alt="" />
                    <span>Loop</span>
                  </div>
                );
              })()}
            {scenes.map((s, i) => {
              const end = Math.min(total, s.end),
                from = Math.min(end, s.start),
                label =
                  from === end
                    ? i +
                      1 +
                      " · Hold · " +
                      s.begin.toFixed(2) +
                      "–" +
                      end.toFixed(2) +
                      " s"
                    : i +
                      1 +
                      " · " +
                      (p.engine && !s.batchMode
                        ? cut(p, i).mode
                        : s.pattern.replace(" ?", " diagonal")) +
                      " · " +
                      from.toFixed(2) +
                      "–" +
                      end.toFixed(2) +
                      " s";
              return (
                <div
                  key={i}
                  style={{
                    left: pct(Math.max(0, s.begin)),
                    width: (100 * (end - Math.max(0, s.begin))) / span + "%",
                  }}
                  title={label}
                  className={index === i ? "chosen" : ""}
                  onPointerDown={() => select(i)}
                >
                  <div
                    style={{
                      width:
                        (100 * (from - s.begin)) / (end - s.begin || 1) + "%",
                    }}
                  />
                  <img src={p.photos[i].thumb} alt="" />
                  <span>{label}</span>
                </div>
              );
            })}
          </div>
          <div className="cursor" ref={cursor} />
        </div>
      </div>
      {a && (
        <div className="row">
          <small>
            Trim {start.toFixed(3)} – {a.end.toFixed(3)} s
          </small>
          <Toggle label="Snap to onsets" value={magnet} set={M} />
          <Field
            label="Shift (ms)"
            min={-5000}
            max={5000}
            value={shift}
            set={H}
          />
          <button
            disabled={
              !shift || !list.length || Math.abs(offset + shift / 1000) > 5
            }
            onClick={() => {
              update({ audio: { ...a, offset: a.offset + shift / 1000 } });
              H(0);
            }}
          >
            Shift all
          </button>
          <button
            onClick={() => {
              choose(null);
              update({
                audio: {
                  ...a,
                  auto: false,
                  edits: undefined,
                  anchor: 0,
                  offset: 0,
                },
                timing: { ...p.timing, mode: "BPM" },
              });
            }}
          >
            Generate from BPM
          </button>
          <button
            disabled={!a.detected}
            onClick={() => {
              choose(null);
              update({
                audio: { ...a, auto: true, edits: undefined, offset: 0 },
                timing: { ...p.timing, bpm: a.detected!.bpm, mode: "BPM" },
              });
            }}
          >
            Restore detection
          </button>
        </div>
      )}
    </section>
  );
}
function elCaptured(e: React.PointerEvent<HTMLDivElement>) {
  return e.currentTarget.hasPointerCapture(e.pointerId);
}
