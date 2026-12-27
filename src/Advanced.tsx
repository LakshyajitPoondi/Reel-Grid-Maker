import { lazy, Suspense } from "react";
const Export = lazy(() => import("./Export"));
import { useState, useEffect, useRef } from "react";
import { Undo2, Redo2, Download } from "lucide-react";
import { useProject, update, undo, redo, useHistory } from "./store";
import {
  effects,
  formats,
  type Project,
  type Override,
  type Animation,
  type Photo,
} from "./project";
import { patterns } from "./engine/patterns";
import { complete } from "./engine/motion";
import { dimensions } from "./engine/grid";
import { timing } from "./engine/timing";
import {
  autoGrid,
  creative,
  styles,
  modes,
  cut,
  revise,
  type Reveal as Settings,
  type Style,
} from "./engine/editorial";
import { Diagnostics } from "./Diagnostics";
import { rates } from "./export/settings";
import { playhead } from "./engine/playback";
import { Field, Toggle, Choice } from "./Fields";
import { Timeline } from "./Timeline";
import { presets, stocks, configuration, restore } from "./presets";
import "./advanced.css";

const defaults = useProject.getInitialState();
function menu<T extends string>(
  label: string,
  value: T,
  options: readonly T[],
  change: (v: T) => void,
) {
  return (
    <label className="menu">
      {label}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => change(e.target.value as T)}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o.replace(" ?", " diagonal")}
          </option>
        ))}
      </select>
    </label>
  );
}
function number(
  label: string,
  value: number,
  set: (v: number) => void,
  max: number,
  min = 0,
  step = 1,
  range = true,
) {
  return (
    <div className="num">
      <Field {...{ label, value, set, max, min, step }} />
      {range && (
        <input
          type="range"
          aria-label={label + " slider"}
          {...{ value, max, min, step }}
          onChange={(e) => set(+e.target.value)}
        />
      )}
    </div>
  );
}
function toggle(label: string, value: boolean, set: (v: boolean) => void) {
  return <Toggle {...{ label, value, set }} />;
}
function Grid({ appearance }: { appearance: boolean }) {
  const { grid: g, format, custom } = useProject(),
    count = g.rows * g.cols;
  const set = (patch: Partial<Project["grid"]>) =>
    update({ grid: { ...g, ...patch } });
  const field = (
    k: keyof typeof g,
    label: string,
    max = 100,
    min = 0,
    step = 1,
  ) => number(label, Number(g[k]), (v) => set({ [k]: v }), max, min, step);
  const color = (k: keyof typeof g, label: string) => (
    <label className="field">
      {label}
      <input
        type="color"
        value={String(g[k])}
        onChange={(e) => set({ [k]: e.target.value })}
      />
    </label>
  );
  const {
    lines,
    color: c,
    opacity,
    thickness,
    radius,
    gapColor,
    background,
    visible,
    border,
    borderColor,
  } = defaults.grid;
  return appearance ? (
    <>
      {toggle("Grid lines", g.lines, (lines) => set({ lines }))}
      {g.lines && (
        <>
          {field("thickness", "Line width", 30, 1)}
          {color("color", "Line colour")}
          {field("opacity", "Opacity", 1, 0, 0.01)}
        </>
      )}
      {field("radius", "Corner radius", 150)}
      {color("gapColor", "Gap colour")}
      {toggle("Canvas background", g.visible, (visible) => set({ visible }))}
      {color("background", "Canvas colour")}
      {field("border", "Outer border", 80)}
      {color("borderColor", "Border colour")}
      <button
        onClick={() =>
          set({
            lines,
            color: c,
            opacity,
            thickness,
            radius,
            gapColor,
            background,
            visible,
            border,
            borderColor,
          })
        }
      >
        Reset appearance
      </button>
      <Grain />
    </>
  ) : (
    <>
      {menu(
        "Aspect ratio",
        format,
        Object.keys(formats) as Project["format"][],
        (format) =>
          update({
            format,
            ...(useProject.getState().engine
              ? { grid: { ...g, ...autoGrid(format) } }
              : {}),
          }),
      )}
      <h3>
        {count} tiles <small>192 maximum</small>
      </h3>
      <p>
        Each dimension is limited by the other.
        {custom.length > 0 && " Changing dimensions clears the saved reveal."}
      </p>
      {field("rows", "Rows", Math.floor(192 / g.cols), 1)}
      {field("cols", "Columns", Math.floor(192 / g.rows), 1)}
      <button
        onClick={() =>
          set(
            useProject.getState().engine
              ? autoGrid(format)
              : dimensions(format, count),
          )
        }
      >
        Auto-fit to aspect ratio
      </button>
      {toggle("Lock square tiles", g.square, (square) => set({ square }))}
      {g.square && (
        <p>Squares fit inside the grid. Alignment places the spare space.</p>
      )}
      {field("gapX", "Horizontal gap")}
      {field("gapY", "Vertical gap")}
      {field("padding", "Padding", 400)}
      {field("width", "Grid width (%)", 100, 10)}
      {field("height", "Grid height (%)", 100, 10)}
      <h3>Alignment</h3>
      <div className="align">
        {Array.from({ length: 9 }, (_, i) => {
          const left = (i % 3) * 50,
            top = Math.floor(i / 3) * 50;
          return (
            <button
              key={i}
              title={
                ["Top", "Middle", "Bottom"][top / 50] +
                " " +
                ["left", "centre", "right"][left / 50]
              }
              aria-pressed={g.left === left && g.top === top}
              onClick={() => set({ left, top })}
            >
              •
            </button>
          );
        })}
      </div>
      {field("left", "Horizontal position (%)")}
      {field("top", "Vertical position (%)")}
      <p>
        Positions use the available margin. Sizes and gaps scale from a 1080 px
        short edge.
      </p>
    </>
  );
}
function Grain() {
  const g = useProject((s) => s.grain);
  const set = (v: Partial<typeof g>) => update({ grain: { ...g, ...v } });
  return (
    <>
      <h3>Film grain</h3>
      <div className="row">
        {Object.entries(stocks).map(([k, grain]) => (
          <button key={k} onClick={() => update({ grain })}>
            {k}
          </button>
        ))}
      </div>
      {toggle("Enable grain", g.enabled !== false && !!g.intensity, (enabled) =>
        set({ enabled, intensity: g.intensity || 0.065 }),
      )}
      {number(
        "Intensity",
        g.intensity,
        (intensity) => set({ intensity, enabled: true }),
        0.5,
        0,
        0.005,
      )}
      {number("Size", g.size, (size) => set({ size }), 8, 0.5, 0.5)}
      {toggle("Monochrome", g.mono, (mono) => set({ mono }))}
      {toggle("Animated", g.animated, (animated) => set({ animated }))}
      {g.animated &&
        number(
          "Frames per second",
          g.speed ?? 24,
          (speed) => set({ speed }),
          60,
          1,
        )}
      {number(
        "Grain seed",
        g.seed ?? 73,
        (seed) => set({ seed }),
        999999,
        0,
        1,
        false,
      )}
      <button onClick={() => update({ grain: defaults.grain })}>
        Reset grain
      </button>
    </>
  );
}
function Reveal({ save }: { save: (groups: number[][]) => void }) {
  const {
      grid: { rows, cols },
      custom,
    } = useProject(),
    count = rows * cols;
  const [groups, G] = useState(custom),
    [multi, M] = useState(false),
    [pending, P] = useState<number[]>([]);
  const ids = Array.from({ length: count }, (_, i) => i);
  function assign() {
    if (pending.length) G([...groups, pending]);
    P([]);
  }
  return (
    <details>
      <summary>Custom reveal sequence</summary>
      <p>
        Choose tiles in order. Saving fills remaining tiles in reading order.
      </p>
      {toggle("Group simultaneous tiles", multi, (v) => {
        assign();
        M(v);
      })}
      <div
        className="reveal"
        style={{ gridTemplateColumns: "repeat(" + cols + ",minmax(24px,1fr))" }}
      >
        {ids.map((i) => {
          const n = groups.findIndex((g) => g.includes(i));
          return (
            <button
              key={i}
              disabled={n >= 0}
              aria-pressed={pending.includes(i)}
              title={"Tile " + (i + 1)}
              onClick={() =>
                multi
                  ? P(
                      pending.includes(i)
                        ? pending.filter((k) => k !== i)
                        : [...pending, i],
                    )
                  : G([...groups, [i]])
              }
            >
              {n >= 0 ? n + 1 : pending.includes(i) ? "+" : "·"}
            </button>
          );
        })}
      </div>
      <div className="row">
        {multi && (
          <button disabled={!pending.length} onClick={assign}>
            Assign group
          </button>
        )}
        <button
          onClick={() =>
            pending.length ? P(pending.slice(0, -1)) : G(groups.slice(0, -1))
          }
        >
          Undo group
        </button>
        <button
          onClick={() => {
            P([]);
            G([]);
          }}
        >
          Clear
        </button>
        <button onClick={() => G([...groups].reverse())}>Reverse</button>
        <button
          onClick={() => {
            G(complete([...groups, pending], count));
            P([]);
          }}
        >
          Fill remaining
        </button>
        <button
          className="primary"
          onClick={() => {
            const all = complete([...groups, pending], count);
            save(all);
            G(all);
            P([]);
          }}
        >
          Save & preview
        </button>
      </div>
    </details>
  );
}

function Editorial({ index, tab }: { index: number; tab: string }) {
  const p = useProject(),
    e = p.engine!,
    t = p.timing,
    fps = p.output.fps;
  const [debug, diagnose] = useState(false);
  const selected = index >= 0 ? cut(p, index) : null,
    v = selected ?? e.global;
  const set = (patch: Partial<Settings>) => update(revise(p, index, patch));
  const field = (
    key: Exclude<keyof Settings, "mode">,
    label: string,
    max = 1,
    min = 0,
    step = 0.01,
  ) => number(label, v[key], (x) => set({ [key]: x }), max, min, step);
  const time = (patch: Partial<typeof t>) =>
    update({ timing: { ...t, ...patch } });
  const scene = timing(p).scenes[Math.max(0, index)];
  return (
    <>
      <h3>{selected ? "Transition override" : "All unlocked transitions"}</h3>
      {selected &&
        toggle("Lock transition", selected.locked, (locked) =>
          update(revise(p, index, { locked })),
        )}
      <div className="row">
        <button
          disabled={selected?.locked}
          onClick={() => update(revise(p, index, "regenerate"))}
        >
          {selected ? "Regenerate" : "Regenerate unlocked"}
        </button>
        {selected ? (
          <>
            <button
              disabled={selected.locked}
              onClick={() => update(revise(p, index, "reset"))}
            >
              Reset to preset
            </button>
            <button
              disabled={selected.locked}
              onClick={() => update(revise(p, index, "global"))}
            >
              Use global settings
            </button>
          </>
        ) : (
          <button onClick={() => update(revise(p, -1, "global"))}>
            Apply global to unlocked
          </button>
        )}
      </div>
      {toggle("Live diagnostics", debug, diagnose)}
      {debug && <Diagnostics />}
      {scene && (
        <button
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent("photo-seek", {
                detail: ((scene.start + scene.end) / 2) % timing(p).total,
              }),
            )
          }
        >
          View transition midpoint
        </button>
      )}
      <fieldset className="cut-controls" disabled={selected?.locked}>
        {tab === "Animation" && (
          <>
            {menu("Reveal mode", v.mode, modes, (mode) =>
              set({
                mode,
                bias:
                  mode === "Dark First"
                    ? 0
                    : mode === "Bright First"
                      ? 1
                      : mode === "Random"
                        ? 0.5
                        : 0.72,
              }),
            )}
            {number(
              "Brightness bias",
              v.bias,
              (bias) =>
                set({
                  bias,
                  mode:
                    bias === 0.5
                      ? "Random"
                      : bias > 0.5
                        ? "Bright First"
                        : "Dark First",
                }),
              1,
              0,
              0.01,
            )}
            <p>
              Moving bias selects a tonal reveal. 0 starts dark, 0.5 randomizes
              and 1 starts bright.
            </p>
            {field("steps", "Steps", 8, 2, 1)}
            {field("shuffle", "Shuffle")}
            {field("coherence", "Spatial coherence")}
            {field("peak", "Peak", 1, 0, 0.001)}
            {field("final", "Final hit", 0.9, 0.01)}
            {field("distribution", "Wave weighting", 1, -1)}
            <p>
              Peak places the middle wave. Weighting shifts tiles earlier (−) or
              later (+). Final hit reserves a share for the last wave.
            </p>
            {selected &&
              number(
                "Seed",
                selected.seed,
                (seed) => update(revise(p, index, { seed })),
                999999,
                0,
                1,
                false,
              )}
          </>
        )}
        {number(
          "Flip frames",
          Math.max(1, Math.round((v.flip * fps) / 24)),
          (frames) => set({ flip: (frames * 24) / fps }),
          fps,
          1,
        )}
        {field("ratio", "Transition ratio", 1, 0.05)}
        {field("seconds", "Override (s)", 60, 0)}
        <p>
          Zero uses the ratio. Flips and waves shorten to fit the available
          frames.
        </p>
        {menu(
          "Pulses per beat",
          String(v.sync),
          ["0", "1", "2", "4", "8"],
          (x) => set({ sync: +x }),
        )}
        <p>Zero disables wave snapping.</p>
      </fieldset>
      <h3>Global timing</h3>
      {menu("Frame rate", String(fps), rates.map(String), (x) =>
        update({ output: { ...p.output, fps: +x } }),
      )}
      {menu(
        "Beats per photo",
        t.mode === "Fixed" ? "Custom" : String(t.beats),
        [...new Set(["1", "2", "4", String(t.beats), "Custom"])],
        (x) =>
          time({
            mode: x === "Custom" ? "Fixed" : "BPM",
            beats: +x || t.beats,
          }),
      )}
      {t.mode === "Fixed" ? (
        number(
          "Seconds per photo",
          t.duration,
          (duration) => time({ duration }),
          60,
          0.1,
          0.01,
        )
      ) : !p.audio ? (
        number("BPM", t.bpm, (bpm) => time({ bpm }), 240, 40, 0.001)
      ) : (
        <p>Set BPM and beat offset in Soundtrack.</p>
      )}
      {toggle("Loop", t.loop, (loop) => time({ loop }))}
      <button
        onClick={() =>
          update({ engine: undefined, timing: { ...t, mode: "Fixed" } })
        }
      >
        Use classic patterns
      </button>
    </>
  );
}
function Motion({
  index,
  select,
  tab,
}: {
  index: number;
  select: (i: number) => void;
  tab: string;
}) {
  const p = useProject(),
    o: Override = index < 0 ? {} : (p.overrides[index] ?? {}),
    a = { ...p.animation, ...o.animation },
    t = { ...p.timing, ...o.timing },
    pattern = o.pattern ?? p.pattern;
  function apply(patch: Override, extra: Partial<Project> = {}) {
    if (index < 0)
      update({
        ...extra,
        ...(patch.pattern && { pattern: patch.pattern }),
        ...(patch.animation && { animation: { ...a, ...patch.animation } }),
        ...(patch.timing && { timing: { ...t, ...patch.timing } }),
      });
    else
      update({
        ...extra,
        overrides: {
          ...p.overrides,
          [index]: {
            ...o,
            ...patch,
            ...(patch.animation && {
              animation: { ...o.animation, ...patch.animation },
            }),
            ...(patch.timing && { timing: { ...o.timing, ...patch.timing } }),
          },
        },
      });
  }
  const anim = (animation: Partial<Animation>) => apply({ animation }),
    time = (timing: Partial<Project["timing"]>) => apply({ timing });
  const options = [
    "All transitions",
    ...p.photos
      .slice(0, p.timing.loop ? undefined : -1)
      .map((_, i) => i + 1 + " → " + (((i + 1) % p.photos.length) + 1)),
  ];
  const mode =
    t.mode === "Fixed"
      ? "Free duration"
      : t.byTiles
        ? "Tiles per beat"
        : "Beats per transition";
  return (
    <>
      {menu("Apply to", options[index + 1], options, (v) =>
        select(options.indexOf(v) - 1),
      )}
      {p.engine && !t.byTiles ? (
        <Editorial index={index} tab={tab} />
      ) : (
        <>
          {index >= 0 ? (
            <button
              disabled={!p.overrides[index]}
              onClick={() => {
                const overrides = { ...p.overrides };
                delete overrides[index];
                update({ overrides });
              }}
            >
              Use global settings
            </button>
          ) : (
            Object.keys(p.overrides).length > 0 && (
              <button onClick={() => update({ overrides: {} })}>
                Clear transition overrides
              </button>
            )
          )}
          {tab === "Animation" && (
            <>
              {menu(
                "Pattern",
                pattern,
                [
                  "Auto mix",
                  ...patterns,
                  ...(p.custom.length ? ["Custom" as const] : []),
                ],
                (pattern) => apply({ pattern }),
              )}
              {toggle("Reverse order", a.reverse, (reverse) =>
                anim({ reverse }),
              )}
              {number(
                "Random seed",
                p.seed,
                (seed) => update({ seed }),
                999999,
                0,
                1,
                false,
              )}
              {mode !== "Tiles per beat" && pattern !== "Custom" && (
                <>
                  {number(
                    "Tiles together",
                    a.size,
                    (size) => anim({ size }),
                    192,
                  )}
                  <p>Zero keeps the pattern's natural groups.</p>
                </>
              )}
              {t.mode === "Fixed" &&
                number(
                  "Group delay (s)",
                  a.delay,
                  (delay) => anim({ delay }),
                  2,
                  0,
                  0.005,
                )}
              {menu("Effect", a.effect, effects, (effect) => anim({ effect }))}
              {a.effect !== "Hard cut" && (
                <>
                  {number(
                    "Effect duration (s)",
                    a.length,
                    (length) => anim({ length }),
                    4,
                    0.01,
                    0.01,
                  )}
                  {menu(
                    "Easing",
                    a.ease,
                    ["Linear", "Ease in", "Ease out", "Ease in-out"],
                    (ease) => anim({ ease }),
                  )}
                  {a.effect.endsWith("slide") &&
                    toggle("Reverse slide", a.backward, (backward) =>
                      anim({ backward }),
                    )}
                </>
              )}
              <p>Delays and effects are capped to fit the transition.</p>
              <Reveal
                key={p.grid.rows + "x" + p.grid.cols + JSON.stringify(p.custom)}
                save={(custom) => {
                  apply({ pattern: "Custom" }, { custom });
                  const plan = timing(useProject.getState()),
                    scene = plan.scenes[Math.max(0, index)];
                  if (scene) {
                    window.dispatchEvent(
                      new CustomEvent("photo-seek", { detail: scene.start }),
                    );
                    window.dispatchEvent(new Event("toggle-play"));
                  }
                }}
              />
            </>
          )}
          <h3>Timing</h3>
          {menu(
            "Mode",
            mode,
            ["Free duration", "Beats per transition", "Tiles per beat"],
            (v) =>
              time({
                mode: v === "Free duration" ? "Fixed" : "BPM",
                byTiles: v === "Tiles per beat",
              }),
          )}
          {t.mode === "Fixed" ? (
            number(
              "Duration (s)",
              t.duration,
              (duration) => time({ duration }),
              60,
              0.05,
              0.01,
            )
          ) : (
            <>
              {t.byTiles ? (
                <>
                  {number(
                    "Tiles per pulse",
                    t.tiles,
                    (tiles) => time({ tiles }),
                    192,
                    1,
                  )}
                  {number(
                    "Pulses per beat",
                    t.subdivision,
                    (subdivision) => time({ subdivision }),
                    8,
                    1,
                  )}
                  <p>
                    Pulse size replaces simultaneous groups while preserving
                    order.
                  </p>
                </>
              ) : (
                number(
                  "Beats per transition",
                  t.beats,
                  (beats) => time({ beats }),
                  64,
                  0.125,
                  0.125,
                )
              )}
              {!p.audio ? (
                number(
                  "BPM",
                  t.bpm,
                  (bpm) => update({ timing: { ...p.timing, bpm } }),
                  240,
                  40,
                )
              ) : (
                <p>
                  Use Soundtrack for automatic detection, tempo, offset and
                  trim.
                </p>
              )}
            </>
          )}
          {number(
            "Photo hold (s)",
            t.hold,
            (hold) => time({ hold }),
            60,
            0,
            0.01,
          )}
          {toggle("Loop", p.timing.loop, (loop) =>
            update({ timing: { ...p.timing, loop } }),
          )}
        </>
      )}
    </>
  );
}

function Framing({
  i,
  nav,
  crop,
}: {
  i: number;
  nav: (i: number) => void;
  crop: (i: number) => void;
}) {
  const photos = useProject((s) => s.photos),
    p = photos[i];
  if (!p) return <p>Add photos to start framing.</p>;
  const set = (patch: Partial<Photo>) =>
    update({
      photos: photos.map((photo, n) =>
        i === n ? { ...photo, ...patch } : photo,
      ),
    });
  return (
    <>
      <div className="row">
        <button disabled={!i} onClick={() => nav(i - 1)}>
          Previous
        </button>
        {i + 1} / {photos.length}
        <button disabled={i === photos.length - 1} onClick={() => nav(i + 1)}>
          Next
        </button>
      </div>
      <button onClick={() => crop(i)}>Drag to reframe</button>
      {p.borderCrop &&
        toggle("Crop detected white border", !!p.trimBorder, (trimBorder) =>
          set({ trimBorder }),
        )}
      {photos.some((x) => x.borderCrop) && (
        <button
          onClick={() =>
            update({
              photos: photos.map((x) =>
                x.borderCrop ? { ...x, trimBorder: true } : x,
              ),
            })
          }
        >
          Crop all detected borders
        </button>
      )}
      {menu("Crop", p.fit ?? "Cover", ["Cover", "Contain"], (fit) =>
        set({ fit }),
      )}
      {number("Zoom", p.zoom, (zoom) => set({ zoom }), 4, 1, 0.01)}
      {number("Horizontal", p.x, (x) => set({ x }), 1, 0, 0.01)}
      {number("Vertical", p.y, (y) => set({ y }), 1, 0, 0.01)}
      {menu(
        "Rotation",
        String(p.rotation ?? 0) + "°",
        ["0°", "90°", "180°", "270°"],
        (v) => set({ rotation: parseInt(v) }),
      )}
      {toggle("Flip horizontally", !!p.flipX, (flipX) => set({ flipX }))}
      {toggle("Flip vertically", !!p.flipY, (flipY) => set({ flipY }))}
      <button
        onClick={() =>
          set({
            trimBorder: false,
            zoom: 1,
            x: 0.5,
            y: 0.5,
            rotation: 0,
            flipX: false,
            flipY: false,
            fit: "Cover",
          })
        }
      >
        Reset framing
      </button>
    </>
  );
}
function Presets() {
  const p = useProject(),
    [name, N] = useState(""),
    [msg, status] = useState("");
  const [saved, save] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem("grid.presets") || "{}") ?? {};
    } catch {
      return {};
    }
  });
  const [choice, C] = useState<string>(p.engine?.style ?? "Classic wave");
  const patch = Object.hasOwn(styles, choice)
    ? creative(p, choice as Style)
    : presets[choice]?.(p);
  return (
    <details>
      <summary>Presets</summary>
      {menu(
        "Preset",
        choice,
        [
          ...Object.keys(styles),
          ...Object.keys(presets),
          ...Object.keys(saved).map((n) => "Local · " + n),
        ],
        C,
      )}
      <p>
        Changes{" "}
        {patch
          ? Object.keys(patch).join(", ")
          : "format, grid, motion, timing, grain and overrides"}
        . Keeps photos and audio.
      </p>
      <button
        onClick={() => {
          try {
            update(patch ?? restore(saved[choice.slice(8)]));
            status("Applied " + choice);
          } catch {
            status("Preset unavailable");
          }
        }}
      >
        Apply preset
      </button>
      <input
        placeholder="New preset name"
        maxLength={40}
        value={name}
        onChange={(e) => N(e.target.value)}
      />
      <button
        disabled={!name.trim() || Object.hasOwn(saved, name.trim())}
        onClick={() => {
          try {
            const next = {
              ...saved,
              [name.trim()]: JSON.stringify(configuration(p)),
            };
            localStorage.setItem("grid.presets", JSON.stringify(next));
            save(next);
            C("Local · " + name.trim());
            N("");
            status("Saved on this device");
          } catch {
            status("Storage unavailable");
          }
        }}
      >
        Save current settings
      </button>
      <p>{msg}</p>
    </details>
  );
}
export default function Advanced({
  panel,
  show,
  crop,
  busy,
}: {
  panel: string;
  show: (v: string) => void;
  crop: (i: number) => void;
  busy: boolean;
}) {
  const p = useProject(),
    history = useHistory(),
    [tab, T] = useState("Grid"),
    [selected, I] = useState(-1),
    [photo, P] = useState(0),
    [exporting, E] = useState(false),
    [help, H] = useState(false);
  const index =
      selected < p.photos.length - (p.timing.loop ? 0 : 1) ? selected : -1,
    i = Math.max(0, Math.min(photo, p.photos.length - 1));
  const inspector = useRef<HTMLDivElement>(null);
  function nav(n: number) {
    P(n);
    window.dispatchEvent(
      new CustomEvent("photo-seek", {
        detail: timing(p).scenes[n]?.begin ?? 0,
      }),
    );
  }
  function tabTo(v: string) {
    T(v);
    if (v === "Photo" && p.photos.length > 0) nav(i);
    inspector.current!.scrollTop = 0;
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        document.querySelector("dialog[open]") ||
        (e.target as HTMLElement).closest(
          "input,textarea,select,[contenteditable]",
        )
      )
        return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") {
        e.preventDefault();
        if (!busy) (e.shiftKey ? redo : undo)();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === "escape") {
        I(-1);
        H(false);
        return;
      }
      if (k === " " && e.target !== document.body) {
        e.preventDefault();
        window.dispatchEvent(new Event("toggle-play"));
        return;
      }
      if (["arrowleft", "arrowright", "home", "end"].includes(k)) {
        e.preventDefault();
        const t =
          k === "home"
            ? 0
            : k === "end"
              ? timing(p).total
              : playhead +
                (k === "arrowleft" ? -1 : 1) *
                  (e.shiftKey ? 1 : 1 / p.output.fps);
        window.dispatchEvent(
          new CustomEvent("photo-seek", {
            detail: Math.max(0, Math.min(t, timing(p).total - 0.000001)),
          }),
        );
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [p, busy]);
  return (
    <>
      <div className="tools row">
        <button title="Undo" disabled={busy || !history.undo} onClick={undo}>
          <Undo2 />
        </button>
        <button title="Redo" disabled={busy || !history.redo} onClick={redo}>
          <Redo2 />
        </button>
        <button title="Keyboard shortcuts" onClick={() => H(!help)}>
          ?
        </button>
        {help && (
          <p className="help">
            Space plays or pauses. ← → step frames. Shift steps one second. Home
            / End jump. Ctrl or Cmd + Z undoes, add Shift to redo. B adds a
            beat. Delete removes a selected beat. Esc clears selection.
          </p>
        )}
        <button
          className="primary"
          disabled={busy || !p.photos.length}
          onClick={() => E(true)}
        >
          <Download />
          Export settings
        </button>
      </div>
      <div className="panels">
        <Choice
          options={["Inspector", "Photos", "Soundtrack", "Timeline"]}
          value={panel}
          onChange={show}
        />
      </div>
      <div className="inspector" ref={inspector}>
        <div className="tabs">
          {["Grid", "Animation", "Timing", "Appearance", "Photo"].map((k) => (
            <button key={k} aria-pressed={tab === k} onClick={() => tabTo(k)}>
              {k}
            </button>
          ))}
        </div>
        <small>Composition · {timing(p).total.toFixed(3)} s</small>
        <Presets />
        {tab === "Grid" || tab === "Appearance" ? (
          <Grid appearance={tab === "Appearance"} />
        ) : tab === "Photo" ? (
          <Framing i={i} nav={nav} crop={crop} />
        ) : (
          <Motion index={index} select={I} tab={tab} />
        )}
      </div>
      <Timeline
        key={p.audio?.id ?? 0}
        index={index}
        select={(n) => {
          P(n);
          I(n);
          if (!p.timing.loop && n === p.photos.length - 1) T("Photo");
          else if (tab !== "Timing") T("Animation");
          inspector.current!.scrollTop = 0;
          if (matchMedia("(max-width: 1000px)").matches)
            requestAnimationFrame(() => show("Inspector"));
        }}
      />
      {exporting && (
        <Suspense fallback={<small>Loading export…</small>}>
          <Export advanced close={() => E(false)} />
        </Suspense>
      )}
    </>
  );
}
