import { Help, describe } from "./Help";
import { lazy, Suspense, useState, type ReactNode } from "react";
const Export = lazy(() => import("./Export"));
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
  modes,
  revealMode,
  revise,
  type Style,
} from "./engine/editorial";
import { Choice, Field, Toggle } from "./Fields";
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
  photos,
}: {
  advanced: boolean;
  photos: ReactNode;
}) {
  const [exporting, show] = useState(false);
  const p = useProject(),
    { format, grid, pattern, speed, timing, grain } = p;
  const fitted = autoGrid(format);
  const matches = ({ cols, rows }: typeof fitted) =>
    cols === grid.cols && rows === grid.rows;
  const selected = !advanced
    ? keys(densities).find((k) => matches(dimensions(format, densities[k])))
    : undefined;
  const automatic = p.engine && matches(fitted);
  const [link, linkGaps] = useState(false);
  const linked = link && grid.gapX === grid.gapY;
  const setGrid = (patch: Partial<Project["grid"]>) =>
    update({ grid: { ...grid, ...patch } });
  const count = grid.rows * grid.cols;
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
    <aside className={advanced ? undefined : "steps"}>
      {photos}
      <Soundtrack />
      {!advanced && (
        <>
          <section>
            <h2>
              Format <small>{formats[format].join(" × ")} px</small>
            </h2>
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
                      automatic
                        ? update({
                            format: f,
                            grid: { ...grid, ...autoGrid(f) },
                          })
                        : !selected
                          ? update({ format: f })
                          : layout(f, selected)
                    }
                  >
                    <i style={{ width: w * scale, height: h * scale }} />
                    {f}
                  </button>
                );
              })}
            </div>
          </section>
          <section>
            <h2>
              Grid <small>{count} / 192 tiles</small>
            </h2>
            <p>
              Few tiles make bold flips. Many tiles make fine, intricate motion.
            </p>
            <div className="settings">
              <div className="setting">
                <span className="withHelp">
                  Grid density
                  <Help name="Grid density" />
                  {!selected && (
                    <small>{automatic ? "Auto-fit" : "Custom"}</small>
                  )}
                </span>
                <Choice
                  options={keys(densities)}
                  value={selected}
                  onChange={(v) => layout(format, v)}
                />
              </div>
              <Field
                slider
                label="Rows"
                min={1}
                max={Math.floor(192 / grid.cols)}
                value={grid.rows}
                set={(rows) => setGrid({ rows })}
              />
              <Field
                slider
                label="Columns"
                min={1}
                max={Math.floor(192 / grid.rows)}
                value={grid.cols}
                set={(cols) => setGrid({ cols })}
              />
              {p.custom.length > 0 && (
                <p>Changing dimensions clears the saved reveal.</p>
              )}
            </div>
            <details>
              <summary>More grid settings</summary>
              <button
                onClick={() =>
                  setGrid(p.engine ? fitted : dimensions(format, count))
                }
              >
                Auto-fit to aspect ratio
              </button>
              <Toggle
                label="Lock square tiles"
                value={grid.square}
                set={(square) => setGrid({ square })}
              />
              <Toggle
                label="Link gaps"
                value={linked}
                set={(v) => {
                  linkGaps(v);
                  if (v) setGrid({ gapY: grid.gapX });
                }}
              />
              {(["gapX", "gapY", "padding"] as const).map((key, i) => (
                <Field
                  key={key}
                  slider
                  label={["Horizontal gap", "Vertical gap", "Padding"][i]}
                  max={i === 2 ? 400 : 100}
                  value={grid[key]}
                  set={(v) =>
                    setGrid(
                      linked && i < 2 ? { gapX: v, gapY: v } : { [key]: v },
                    )
                  }
                />
              ))}
              <Toggle
                label="Grid lines"
                value={grid.lines}
                set={(lines) => setGrid({ lines })}
              />
              {grid.lines && (
                <>
                  <Field
                    slider
                    label="Line thickness"
                    min={1}
                    max={30}
                    value={grid.thickness}
                    set={(thickness) => setGrid({ thickness })}
                  />
                  <Field
                    slider
                    label="Line opacity"
                    step={0.01}
                    max={1}
                    value={grid.opacity}
                    set={(opacity) => setGrid({ opacity })}
                  />
                  <label className="field">
                    Line colour
                    <input
                      type="color"
                      value={grid.color}
                      onChange={(e) => setGrid({ color: e.target.value })}
                    />
                  </label>
                </>
              )}
            </details>
          </section>
          <section>
            <h2>Look</h2>
            <p>Start from a preset, then adjust how the tiles move.</p>
            <div className="settings">
              <div className="setting">
                <span className="withHelp">
                  <label htmlFor="creative">Creative preset</label>
                  <Help name="Creative preset" />
                </span>
                <select
                  id="creative"
                  value={p.engine?.style ?? "Classic"}
                  onChange={(e) =>
                    update(
                      e.target.value === "Classic"
                        ? {
                            engine: undefined,
                            timing: {
                              ...(p.audio
                                ? timing
                                : useProject.getInitialState().timing),
                              loop: timing.loop,
                              bpm: timing.bpm,
                              mode: p.audio ? timing.mode : "Fixed",
                            },
                          }
                        : {
                            engine: creative(p, e.target.value as Style).engine,
                            ...(!p.engine && !p.audio
                              ? {
                                  timing: {
                                    ...timing,
                                    mode: "BPM",
                                    beats: 2,
                                    byTiles: false,
                                  },
                                }
                              : {}),
                          },
                    )
                  }
                >
                  {keys(styles).map((s) => (
                    <option data-note={describe(s)} key={s}>
                      {s}
                    </option>
                  ))}
                  <option data-note={describe("Classic")} value="Classic">
                    Classic patterns
                  </option>
                </select>
              </div>
              {p.engine ? (
                <div className="setting">
                  <span className="withHelp">
                    <label htmlFor="reveal">Animation pattern</label>
                    <Help name="Animation pattern" />
                  </span>
                  <select
                    id="reveal"
                    value={p.engine.global.mode}
                    onChange={(e) =>
                      update(
                        revise(
                          p,
                          -1,
                          revealMode(e.target.value as (typeof modes)[number]),
                        ),
                      )
                    }
                  >
                    {modes.map((m) => (
                      <option data-note={describe(m)} key={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="setting">
                  <span className="withHelp">
                    <label htmlFor="motion">Transition pattern</label>
                    <Help name="Transition pattern" />
                  </span>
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
                      <option
                        data-note={describe(k)}
                        key={k}
                        value={motions[k]}
                      >
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {p.engine && (
                <>
                  <div className="setting">
                    <span className="withHelp">
                      Photo duration
                      <Help name="Photo duration" />
                    </span>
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
                  </div>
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
                  <div className="setting">
                    <span className="withHelp">
                      Photo duration
                      <Help name="Photo duration" />
                      {customSpeed && <small>Custom</small>}
                      {timing.mode === "BPM" && (
                        <small>
                          {timing.byTiles
                            ? "Custom grouping"
                            : timing.beats + " beats per photo"}
                        </small>
                      )}
                    </span>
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
                  </div>
                </>
              )}
              <div className="setting">
                <span className="withHelp">
                  Film grain
                  <Help name="Film grain" />
                  {customGrain && <small>Custom</small>}
                </span>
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
              </div>
            </div>
            <div className="row">
              <button
                data-help="Randomize transitions"
                onClick={() =>
                  update(
                    p.engine
                      ? revise(p, -1, "regenerate")
                      : {
                          pattern: "Seeded random",
                          seed: (p.seed + 1) % 1000000,
                        },
                  )
                }
              >
                Randomize transitions
              </button>
            </div>
            {p.engine && (
              <details>
                <summary>More motion settings</summary>
                <Field
                  slider
                  label="Steps"
                  min={2}
                  max={8}
                  value={p.engine.global.steps}
                  set={(steps) => update(revise(p, -1, { steps }))}
                />
                <Field
                  slider
                  label="Transition ratio"
                  min={0.05}
                  max={1}
                  step={0.01}
                  value={p.engine.global.ratio}
                  set={(ratio) => update(revise(p, -1, { ratio }))}
                />
                <Field
                  slider
                  label="Spatial coherence"
                  max={1}
                  step={0.01}
                  value={p.engine.global.coherence}
                  set={(coherence) => update(revise(p, -1, { coherence }))}
                />
              </details>
            )}
          </section>
        </>
      )}

      {!advanced && (
        <section>
          <h2>Export</h2>
          <p>Your video is made in this browser. Nothing is uploaded.</p>
          <div className="row">
            <button
              className="primary"
              disabled={!p.photos.length}
              onClick={() => show(true)}
            >
              Export MP4
            </button>
          </div>
        </section>
      )}
      {exporting && (
        <Suspense fallback={<small>Loading export…</small>}>
          <Export close={() => show(false)} />
        </Suspense>
      )}
    </aside>
  );
}
