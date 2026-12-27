import { lazy, Suspense, useState } from "react";
const Export = lazy(() => import("./Export"));
import {
  SlidersHorizontal,
  Download,
  Shuffle,
  ChevronDown,
} from "lucide-react";
import { formats, type Format, type Project } from "./project";
import { densities, dimensions } from "./engine/grid";
import { motions, levels, speeds } from "./engine/quick";
import { useProject, update } from "./store";
import { Soundtrack } from "./Soundtrack";
import { beatSpeeds } from "./engine/audio";
import {
  creative,
  autoGrid,
  styles,
  revise,
  type Style,
} from "./engine/editorial";
import { Choice, Field } from "./Fields";
const keys = <T extends object>(v: T) => Object.keys(v) as (keyof T & string)[];
const labels = [
  "Vertical reels",
  "Landscape video",
  "Landscape photography",
  "Portrait photo posts",
  "Landscape 3:2",
  "Portrait 2:3",
  "Square",
  "Portrait photography",
];
export function Controls({
  advanced,
  open,
}: {
  advanced: boolean;
  open: () => void;
}) {
  const [exporting, show] = useState(false);
  const p = useProject(),
    { format, grid, density, pattern, speed, timing, grain } = p;
  const auto = advanced ? grid : dimensions(format, densities[density]),
    custom = grid.rows !== auto.rows || grid.cols !== auto.cols;
  const customMotion =
    !Object.values(motions).some((m) => m === pattern) ||
    Object.values(p.overrides).some((o) => o.pattern || o.animation) ||
    p.animation.reverse ||
    p.animation.effect !== "Hard cut" ||
    p.animation.size > 0 ||
    p.animation.delay > 0;
  const customSpeed =
    Object.values(p.overrides).some((o) => o.timing) ||
    (timing.mode === "Fixed"
      ? timing.duration !== speeds[speed].duration ||
        timing.hold !== speeds[speed].hold
      : timing.byTiles || timing.beats !== beatSpeeds[speed]);
  const customGrain =
    grain.enabled === false ||
    !Object.values(levels).some((v) => v === grain.intensity) ||
    grain.size !== 2 ||
    !grain.mono ||
    !grain.animated ||
    grain.seed !== undefined ||
    grain.speed !== undefined;
  function layout(format: Format, density: Project["density"]) {
    update({
      format,
      density,
      grid: { ...grid, ...dimensions(format, densities[density]) },
    });
  }
  return (
    <aside>
      {!advanced && (
        <>
          {" "}
          <section>
            <h3>
              Format <small>{formats[format].join(" x ")}</small>
            </h3>
            <div className="formats">
              {keys(formats).map((f, i) => {
                const [w, h] = formats[f],
                  scale = 22 / Math.max(w, h);
                return (
                  <button
                    key={f}
                    title={labels[i]}
                    aria-pressed={f === format}
                    onClick={() =>
                      p.engine
                        ? update({
                            format: f,
                            grid: { ...grid, ...autoGrid(f) },
                          })
                        : custom
                          ? update({ format: f })
                          : layout(f, density)
                    }
                  >
                    <i style={{ width: w * scale, height: h * scale }} />
                    {f}
                  </button>
                );
              })}
            </div>

            <h3>
              <label htmlFor="creative">Creative preset</label>
              <small>
                {grid.cols} × {grid.rows} tiles
              </small>
            </h3>
            <div className="select">
              <SlidersHorizontal />
              <select
                id="creative"
                value={p.engine?.style ?? "Classic"}
                onChange={(e) =>
                  update(
                    e.target.value === "Classic"
                      ? {
                          engine: undefined,
                          timing: {
                            ...useProject.getInitialState().timing,
                            loop: timing.loop,
                            bpm: timing.bpm,
                            mode: p.audio ? "BPM" : "Fixed",
                          },
                        }
                      : creative(p, e.target.value as Style),
                  )
                }
              >
                {keys(styles).map((s) => (
                  <option key={s}>{s}</option>
                ))}
                <option value="Classic">Classic patterns</option>
              </select>
              <ChevronDown />
            </div>
            {p.engine && (
              <>
                <div className="quick-actions">
                  <button onClick={() => update(revise(p, -1, "regenerate"))}>
                    <Shuffle />
                    Randomize transitions
                  </button>
                  {!p.audio && timing.mode === "BPM" && (
                    <Field
                      label="BPM"
                      value={timing.bpm}
                      min={40}
                      max={240}
                      step={0.001}
                      set={(bpm) => update({ timing: { ...timing, bpm } })}
                    />
                  )}
                </div>
                <h3>Photo duration</h3>
                <Choice
                  options={["1 beat", "2 beats", "4 beats", "Custom"]}
                  value={
                    timing.mode === "Fixed"
                      ? "Custom"
                      : timing.byTiles
                        ? undefined
                        : timing.beats +
                          (timing.beats === 1 ? " beat" : " beats")
                  }
                  onChange={(v) =>
                    update({
                      timing: {
                        ...timing,
                        byTiles: false,
                        mode: v === "Custom" ? "Fixed" : "BPM",
                        beats: parseInt(v) || timing.beats,
                      },
                    })
                  }
                />
                {timing.mode === "Fixed" && (
                  <Field
                    label="Seconds per photo"
                    min={0.1}
                    max={60}
                    step={0.01}
                    value={timing.duration}
                    set={(duration) =>
                      update({ timing: { ...timing, duration } })
                    }
                  />
                )}
              </>
            )}
            {!p.engine && (
              <>
                <h3>
                  Grid density{" "}
                  <small>
                    {custom ? "Custom · " : ""}
                    {grid.cols * grid.rows} tiles
                  </small>
                </h3>
                <Choice
                  options={keys(densities)}
                  value={custom ? undefined : density}
                  onChange={(v) => layout(format, v)}
                />
                <label className="switch">
                  Grid lines
                  <input
                    type="checkbox"
                    checked={grid.lines}
                    onChange={(e) =>
                      update({ grid: { ...grid, lines: e.target.checked } })
                    }
                  />
                </label>
                <h3>
                  <label htmlFor="motion">Transition pattern</label>
                </h3>
                <div className="select">
                  <Shuffle />
                  <select
                    id="motion"
                    value={customMotion ? "custom" : pattern}
                    onChange={(e) =>
                      update({
                        pattern: e.target.value as Project["pattern"],
                        animation: useProject.getInitialState().animation,
                        overrides: Object.fromEntries(
                          Object.entries(p.overrides).map(([k, o]) => [
                            k,
                            { timing: o.timing },
                          ]),
                        ),
                      })
                    }
                  >
                    {customMotion && (
                      <option value="custom" disabled>
                        Custom
                      </option>
                    )}
                    {keys(motions).map((k) => (
                      <option key={k} value={motions[k]}>
                        {k}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </div>
                <h3>
                  Speed {customSpeed && <small>Custom</small>}
                  {timing.mode === "BPM" && (
                    <small>
                      {timing.byTiles
                        ? "Custom grouping"
                        : timing.beats + " beats per photo"}
                    </small>
                  )}
                </h3>
                <Choice
                  options={keys(speeds)}
                  value={customSpeed ? undefined : speed}
                  onChange={(speed) =>
                    update({
                      speed,
                      overrides: Object.fromEntries(
                        Object.entries(p.overrides).map(([k, o]) => [
                          k,
                          { ...o, timing: undefined },
                        ]),
                      ),
                      timing: {
                        ...timing,
                        ...(timing.mode === "BPM"
                          ? { byTiles: false, beats: beatSpeeds[speed] }
                          : speeds[speed]),
                      },
                    })
                  }
                />
              </>
            )}
            <h3>Film grain {customGrain && <small>Custom</small>}</h3>
            <Choice
              options={keys(levels)}
              value={
                customGrain
                  ? undefined
                  : keys(levels).find((k) => levels[k] === grain.intensity)!
              }
              onChange={(v) =>
                update({
                  grain: {
                    ...useProject.getInitialState().grain,
                    intensity: levels[v],
                  },
                })
              }
            />
          </section>
        </>
      )}
      <Soundtrack />
      {!advanced && (
        <div className="future">
          <button onClick={open}>
            <SlidersHorizontal />
            Open advanced editor
          </button>
          <button
            className="primary"
            disabled={!p.photos.length}
            onClick={() => show(true)}
          >
            <Download />
            Export MP4
          </button>
        </div>
      )}
      {exporting && (
        <Suspense fallback={<small>Loading export…</small>}>
          <Export close={() => show(false)} />
        </Suspense>
      )}
    </aside>
  );
}
