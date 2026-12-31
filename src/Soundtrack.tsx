import { useEffect, useRef, useState } from "react";
import { AudioLines, Volume2, VolumeX, Plus } from "lucide-react";
import { useProject, update } from "./store";
import { importTrack, removeTrack, reliable, type Track } from "./engine/audio";
import { timing } from "./engine/timing";
import { transport } from "./engine/playback";
import { analyze } from "./engine/worker";
import { Choice, Field, progressStyle } from "./Fields";
import { Wave } from "./Wave";
import type { Project } from "./project";

export function Soundtrack() {
  const p = useProject(),
    { audio: a, timing: t } = p;
  const input = useRef<HTMLInputElement>(null),
    taps = useRef<number[]>([]),
    generation = useRef(0);
  const [progress, status] = useState(""),
    [error, message] = useState(""),
    [repeat, again] = useState(0);
  async function load(file: File) {
    const token = ++generation.current;
    message("Decoding audio…");
    try {
      await importTrack(file);
      if (token === generation.current) message("");
    } catch (e) {
      if (token === generation.current)
        message(e instanceof Error ? e.message : "Unable to load soundtrack.");
    }
  }
  useEffect(() => {
    function drop(e: Event) {
      void load((e as CustomEvent<File>).detail);
    }
    function blocked() {
      message("Audio is suspended. Press Play to retry.");
    }
    window.addEventListener("audio-drop", drop);
    transport.addEventListener("blocked", blocked);
    return () => {
      window.removeEventListener("audio-drop", drop);
      transport.removeEventListener("blocked", blocked);
      // Playback detaches its sources on navigation. Keep the Grid project audio.
    };
  }, []);
  useEffect(() => {
    taps.current = [];
    if (!a) return;
    try {
      return analyze(a.id, status);
    } catch {
      status("Analysis failed. Set BPM manually.");
    }
  }, [a?.id, repeat]);
  function change(
    audio: Partial<Track>,
    patch: Partial<Project["timing"]> = {},
  ) {
    if (a)
      update((current) =>
        current.audio?.id === a.id
          ? {
              audio: { ...current.audio, ...audio },
              timing: Object.keys(patch).length
                ? { ...current.timing, ...patch }
                : current.timing,
            }
          : current,
      );
  }
  function manual(bpm: number) {
    change(
      {
        auto: false,
        edits: undefined,
        anchor: a?.auto ? a.detected?.markers[0] : a?.anchor,
      },
      { mode: "BPM", bpm },
    );
  }
  function tap() {
    const now = performance.now();
    const list = (taps.current =
      now - (taps.current.at(-1) ?? 0) > 1800
        ? [now]
        : [...taps.current.slice(-7), now]);
    if (list.length > 1)
      manual(
        Math.max(
          40,
          Math.min(
            240,
            Math.round((600000 * (list.length - 1)) / (now - list[0])) / 10,
          ),
        ),
      );
  }
  const d = a?.detected,
    short = a ? timing(p).total - (a.end - a.start) : 0;
  const mode = t.mode === "Fixed" ? "Free" : a?.auto ? "Auto" : "Manual";
  return (
    <section
      className="sound"
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        if (
          e.dataTransfer.files.length === 1 &&
          !e.dataTransfer.files[0].type.startsWith("image/")
        ) {
          e.preventDefault();
          void load(e.dataTransfer.files[0]);
        }
      }}
    >
      <input
        hidden
        type="file"
        ref={input}
        accept="audio/*,.mp3,.wav,.aac,.m4a,.ogg,.flac"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void load(f);
          e.target.value = "";
        }}
      />
      <h3>
        <span>
          <AudioLines /> Soundtrack
        </span>
        <button onClick={() => input.current?.click()}>
          {a ? (
            "Replace audio"
          ) : (
            <>
              <Plus />
              Add audio
            </>
          )}
        </button>
      </h3>
      <p>
        Add a soundtrack to synchronize your photo transitions to its rhythm.
        You can also enter the BPM manually if automatic detection needs
        correction.
      </p>
      {error && <p role="alert">{error}</p>}
      {!a ? (
        <>
          <Field
            label="BPM"
            value={t.bpm}
            min={40}
            max={240}
            step={0.001}
            set={(bpm) => update({ timing: { ...t, bpm, mode: "BPM" } })}
          />
          {t.mode === "Fixed" && (
            <p>Editing BPM switches from seconds to beats.</p>
          )}
        </>
      ) : (
        <>
          <div className="soundrow">
            <strong title={a.name}>{a.name}</strong>
            <small>{a.duration.toFixed(2)} s</small>
            <button
              onClick={() => {
                generation.current++;
                removeTrack();
                message("");
              }}
            >
              Remove audio
            </button>
          </div>
          <Wave track={a} />
          <div className="soundrow">
            <button
              onClick={() => window.dispatchEvent(new Event("toggle-play"))}
            >
              Play / pause
            </button>
            <button onClick={() => change({ start: 0, end: a.duration })}>
              Reset trim
            </button>
          </div>
          <div className="soundrow">
            <button
              title={a.muted ? "Unmute" : "Mute"}
              onClick={() => change({ muted: !a.muted })}
            >
              {a.muted ? <VolumeX /> : <Volume2 />}
            </button>
            <input
              aria-label="Volume"
              type="range"
              min="0"
              max="1"
              step=".01"
              value={a.volume}
              style={progressStyle(a.volume, 0, 1)}
              onChange={(e) => change({ volume: +e.target.value })}
            />
            <Field
              label="Volume (%)"
              value={Math.round(100 * a.volume)}
              max={100}
              set={(v) => change({ volume: v / 100 })}
            />
          </div>
          <div className="trim">
            <Field
              label="Start (s)"
              value={a.start}
              step={0.001}
              max={Math.floor((a.end - 0.001) * 1000) / 1000}
              set={(start) => change({ start })}
            />
            <Field
              label="Trim end (s)"
              min={a.start + 0.001}
              step={0.001}
              max={a.duration}
              value={+a.end.toFixed(3)}
              set={(end) => change({ end })}
            />
          </div>
          {short > 0.00001 && (
            <p role="alert">
              Audio ends {short.toFixed(2)} s early. The reel continues
              silently. Extend the trim or choose a faster speed.
            </p>
          )}
          <div className="soundrow">
            <p role="status">
              {progress ||
                (d
                  ? (d.confidence < reliable ? "Low confidence" : "Detected") +
                    " · " +
                    +d.bpm.toFixed(2) +
                    " BPM · " +
                    Math.round(d.confidence * 100) +
                    "%"
                  : "")}
            </p>
            <button onClick={() => again(repeat + 1)}>Detect again</button>
          </div>
          {!progress && d && d.confidence < reliable && (
            <p>Check the beat. Try Half, Double or tap the tempo.</p>
          )}
          <Choice
            options={["Auto", "Manual", "Free"] as const}
            value={mode}
            onChange={(v) =>
              v === "Manual"
                ? manual(t.bpm)
                : v === "Free"
                  ? change({}, { mode: "Fixed" })
                  : change(
                      { auto: true, edits: undefined },
                      { mode: "BPM", bpm: d?.bpm ?? t.bpm },
                    )
            }
          />
          {mode !== "Free" && (
            <div className="soundrow">
              <span>
                {mode === "Manual" ? "Manual" : "Preview"} · {+t.bpm.toFixed(2)}{" "}
                BPM
              </span>
              <button disabled={t.bpm < 80} onClick={() => manual(t.bpm / 2)}>
                Half
              </button>
              <button disabled={t.bpm > 120} onClick={() => manual(t.bpm * 2)}>
                Double
              </button>
            </div>
          )}
          <details open={mode === "Manual" || undefined}>
            <summary>Sync settings</summary>
            {mode !== "Free" && (
              <>
                <div className="soundrow">
                  <Field
                    label="Manual BPM"
                    min={40}
                    max={240}
                    value={t.bpm}
                    step={0.001}
                    set={manual}
                  />
                  <button onClick={tap}>Tap tempo</button>
                </div>
                <Field
                  label="Beat offset (ms)"
                  min={-5000}
                  max={5000}
                  value={Math.round(a.offset * 1000)}
                  set={(v) => change({ offset: v / 1000 })}
                />
                <p>
                  Negative moves reveals earlier, positive moves them later.
                </p>
                <Choice
                  options={["Beats per photo", "Tiles per beat"] as const}
                  value={t.byTiles ? "Tiles per beat" : "Beats per photo"}
                  onChange={(v) =>
                    change({}, { byTiles: v === "Tiles per beat" })
                  }
                />
                {t.byTiles ? (
                  <>
                    <div className="choices">
                      {[0.25, 0.5, 1, 2, 4, 8].map((n) => (
                        <button
                          key={n}
                          aria-pressed={t.tiles === n}
                          onClick={() => change({}, { tiles: n })}
                        >
                          {n === 0.25 ? "¼" : n === 0.5 ? "½" : n}
                        </button>
                      ))}
                    </div>
                    <Field
                      label="Custom tiles per beat"
                      min={1}
                      max={192}
                      value={Math.max(1, t.tiles)}
                      set={(tiles) => change({}, { tiles })}
                    />
                  </>
                ) : (
                  <Field
                    label={
                      p.engine ? "Beats per photo" : "Beats per transition"
                    }
                    min={p.engine ? 1 : 0.125}
                    step={0.125}
                    max={64}
                    value={t.beats}
                    set={(beats) => change({}, { beats })}
                  />
                )}
              </>
            )}
            {p.engine && !t.byTiles ? (
              mode === "Free" && (
                <Field
                  label="Photo duration (s)"
                  min={0.1}
                  max={60}
                  step={0.01}
                  value={t.duration}
                  set={(duration) => change({}, { duration })}
                />
              )
            ) : (
              <Field
                label={
                  mode === "Free" ? "Photo hold (s)" : "Minimum photo hold (s)"
                }
                max={60}
                step={0.01}
                value={t.hold}
                set={(hold) => change({}, { hold })}
              />
            )}
          </details>
        </>
      )}
    </section>
  );
}
