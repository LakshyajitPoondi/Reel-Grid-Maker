import { lazy, Suspense } from "react";
import { Help, TooltipLayer } from "../Help";
import { presets, currentPreset } from "./presets";
import { levels } from "../engine/quick";
import { colourSort } from "../engine/colour";
import {
  pausePreview,
  historyState,
  restore,
  resetHistory,
  playhead,
  notice,
} from "./player";
import { Choice } from "../Fields";
import { renderYearRecapFrame } from "./render";
import { PreviewPool } from "./frames";
import { fonts } from "./fonts";
const Export = lazy(() => import("../Export"));
import { create } from "zustand";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Replace,
  Trash2,
  Shuffle,
  Plus,
  RefreshCw,
} from "lucide-react";
import { Field, Toggle } from "../Fields";
import { TemplatePreview } from "../Preview";
import { formats } from "../project";
import { importMedia, type Memory } from "./media";
import { samples } from "../engine/imageManager";
import { move, shuffle } from "../engine/quick";
import { connect, useRecap } from "./player";
import { entrances, modes, type YearRecapProject } from "./scene";
import "./recap.css";

import { loadSoundtrack, Music, ClipTools } from "./MediaControls";
import { Timeline, transition } from "./Timeline";
import { jump } from "./player";
import { isAudio, release } from "../engine/audio";
import { music, spawner } from "./scene";
const set = useRecap.setState;
type Key<T> = {
  [K in keyof YearRecapProject]: YearRecapProject[K] extends T ? K : never;
}[keyof YearRecapProject];
function Inspector({
  advanced,
  background = false,
}: {
  advanced: boolean;
  background?: boolean;
}) {
  const p = useRecap();

  const beat = music(p);
  const range = (
    key: Key<number>,
    label: string,
    min: number,
    max: number,
    step = 1,
  ) => (
    <Field
      slider
      label={label}
      min={+min.toFixed(3)}
      max={+max.toFixed(3)}
      step={step}
      value={p[key]}
      set={(value) => set({ [key]: value })}
    />
  );
  const toggle = (key: Key<boolean>, label: string) => (
    <Toggle
      label={label}
      value={p[key]}
      set={(value) => set({ [key]: value })}
    />
  );
  const select = (
    key: Key<string>,
    label: string,
    options: readonly string[],
  ) => (
    <label className="setting">
      <span className="withHelp">
        {label}
        <Help name={label} />
      </span>
      <select
        aria-label={label}
        value={p[key]}
        onChange={(e) =>
          set({
            [key]: e.target.value,
            ...(key === "format" ? { framed: false } : {}),
          })
        }
      >
        {options.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
  const text = (
    key: "title" | "subtitle" | "color" | "outro",
    label: string,
  ) => (
    <label className="setting">
      {label}
      <input
        type={key === "color" ? "color" : "text"}
        value={p[key]}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </label>
  );
  const group = (name: string, children: ReactNode, open = false) => (
    <section key={name}>
      <details open={open}>
        <summary>{name}</summary>
        <div className="settings">{children}</div>
      </details>
    </section>
  );

  const heroFields = (
    <>
      {p.hero?.clip && <ClipTools item={p.hero} hero />}
      {select("crop", "Crop mode", ["Cover", "Contain"])}
      {range("x", "Horizontal position", 0, 1, 0.01)}
      {range("y", "Vertical position", 0, 1, 0.01)}
      {range("zoom", "Background zoom", 1, 3, 0.01)}
      {range("brightness", "Brightness", 0.2, 1.8, 0.01)}
      {range("dim", "Dimming", 0, 1, 0.01)}
      {range("blur", "Blur", 0, 20)}
      {range("push", "Background push-in", 0, 0.25, 0.01)}
    </>
  );
  if (background) return heroFields;
  const duration = (
    <>
      <Field
        slider
        label="Duration (s)"
        min={5}
        max={60}
        step={0.5}
        value={p.duration}
        set={(duration) => {
          const k = duration / p.duration;
          const build = Math.max(0.1, Math.min(duration - 0.4, p.build * k));
          const flight = Math.max(
            build + 0.1,
            Math.min(duration - 0.3, p.flight * k),
          );
          const drop = Math.max(
            flight + 0.1,
            Math.min(duration - 0.2, p.drop * k),
          );
          const end = Math.max(drop + 0.1, Math.min(duration - 0.1, p.end * k));
          set({
            duration,
            regionEnd: duration,
            regionStart: 0,
            build,
            flight,
            drop,
            end,
          });
        }}
      />
    </>
  );
  const format = (
    <>
      {select("format", "Aspect ratio", Object.keys(formats))}
      <div className="setting">
        <span className="withHelp">
          Export framing
          <Help name="Export framing" />
        </span>
        <select
          aria-label="Export framing"
          value={+p.framed}
          onChange={(e) =>
            set(
              +e.target.value
                ? { framed: true, format: "16:9" }
                : { framed: false },
            )
          }
        >
          <option value="0">Native</option>
          <option value="1">Landscape in 9:16</option>
        </select>
      </div>
    </>
  );
  const grain = (
    <label className="setting">
      Film grain
      <select
        aria-label="Film grain"
        value={
          Object.entries(levels).find(
            ([, v]) => v === p.grain.intensity,
          )?.[0] ?? "Custom"
        }
        onChange={(e) =>
          set({
            grain: {
              ...p.grain,
              intensity: levels[e.target.value as keyof typeof levels],
            },
          })
        }
      >
        <option disabled>Custom</option>
        {Object.keys(levels).map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </label>
  );
  const preset = (
    <label className="setting">
      Creative preset
      <select
        aria-label="Creative preset"
        value={currentPreset(p)}
        onChange={(e) => set(presets[e.target.value])}
      >
        <option disabled>Custom</option>
        {Object.keys(presets).map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </label>
  );
  function choices(
    label: string,
    key: "density" | "speed",
    values: Record<string, number>,
  ) {
    return (
      <div>
        <span className="withHelp">
          {label}
          <Help name={label} />
        </span>
        <Choice
          options={Object.keys(values)}
          value={Object.keys(values).find((n) => p[key] === values[n])}
          onChange={(v) => set({ [key]: values[v] })}
        />
      </div>
    );
  }
  return (
    <aside>
      {group("Soundtrack", <Music />, !advanced)}
      {group("Format", format, !advanced)}
      <section>{preset}</section>
      {!advanced ? (
        <>
          {group(
            "Memory animation",
            <>
              {choices("Memory density", "density", {
                Low: 55,
                Medium: 75,
                High: 100,
              })}
              {choices("Camera speed", "speed", {
                Slow: 0.5,
                Normal: 0.85,
                Fast: 1.4,
              })}
              {select("mode", "Direction", modes)}
              {select("entrance", "Card entrance", entrances)}
              {toggle("flashes", "Photo flashes")}
              {grain}
            </>,
            true,
          )}
          {group(
            "Typography",
            <>
              {text("title", "Year text")}
              {text("subtitle", "Subtitle")}
              {select("font", "Font", fonts)}
              {range("fontSize", "Font size (%)", 4, 32)}
              {text("color", "Text colour")}
              {toggle("bigTitle", "Large montage title")}
            </>,
          )}
          {group(
            "Timing and ending",
            <>
              {duration}
              {toggle("montage", "Closing montage")}
              {p.montage &&
                range(
                  "drop",
                  "Montage start (s)",
                  p.flight + 0.1,
                  p.end - 0.1,
                  0.01,
                )}
              {select("ending", "Ending mode", [
                "Hero",
                "Year title",
                "Year change",
                "Fade to black",
                "Hold memory",
                "Seamless loop",
              ])}
              {p.ending === "Year change" && text("outro", "Ending text")}
            </>,
          )}
        </>
      ) : (
        <>
          {group(
            "Phase timing",
            <>
              {duration}
              {range("build", "Buildup start (s)", 0.1, p.flight - 0.1, 0.01)}
              {range(
                "flight",
                "Flight start (s)",
                p.build + 0.1,
                p.drop - 0.1,
                0.01,
              )}
              {range(
                "drop",
                "Montage start (s)",
                p.flight + 0.1,
                p.end - 0.1,
                0.01,
              )}
              {range(
                "end",
                "Ending start (s)",
                p.drop + 0.1,
                p.duration - 0.1,
                0.01,
              )}
              <button
                onClick={() => {
                  const [build, flight, drop, end] = [
                    p.build,
                    p.flight,
                    p.drop,
                    p.end,
                  ].map((t) => +beat.nearest(t).toFixed(3));
                  if (
                    build >= 0.1 &&
                    flight - build >= 0.1 &&
                    drop - flight >= 0.1 &&
                    end - drop >= 0.1 &&
                    p.duration - end >= 0.1
                  )
                    set({ build, flight, drop, end });
                  else transition(p, drop);
                }}
              >
                Snap phases to beats
              </button>
              <button onClick={() => transition(p, beat.nearest(p.drop))}>
                Snap montage to beat
              </button>
              <button
                onClick={() =>
                  transition(p, beat.nearest((9.5 * p.duration) / 14))
                }
              >
                Reset suggested transition
              </button>
              <button onClick={() => jump(p.drop - 1, true)}>
                Preview transition
              </button>
            </>,
          )}
          {group(
            "Closing montage",
            <>
              {toggle("montage", "Enable montage")}
              {select("transition", "Transition", [
                "Hard cut",
                "Camera through memory",
                "Flash",
                "Crossfade",
              ])}
              {p.sync === "Seconds"
                ? range("cutSeconds", "Cut interval (s)", 0.05, 4, 0.01)
                : range("cuts", "Cuts per beat", 0.5, 8, 0.25)}
              {select("accent", "Cuts", ["Hard cut", "Crossfade", "Flash"])}
              {select("layout", "Layout", [
                "Full frame",
                "Two panels",
                "Three panels",
                "Auto Mix",
              ])}
              {select("order", "Order", [
                "Shuffle",
                "Memory order",
                "Subset",
                "Custom",
              ])}
              {["Custom", "Subset"].includes(p.order) && (
                <>
                  <small>
                    {p.order === "Custom"
                      ? "Select in playback order. Remaining memories follow."
                      : "Select memories to include. Empty uses all."}
                  </small>
                  <div className="order">
                    {p.photos.map((m, i) => {
                      const n = p.selection.indexOf(m.id!);
                      return (
                        <button
                          key={i}
                          aria-pressed={n >= 0}
                          onClick={() =>
                            set({
                              selection:
                                n < 0
                                  ? [...p.selection, m.id!]
                                  : p.selection.filter((v) => v !== m.id),
                            })
                          }
                        >
                          {i + 1}
                          {n >= 0 ? " · " + (n + 1) : ""}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </>,
          )}
          {group(
            "Ending",
            <>
              {select("ending", "Ending mode", [
                "Hero",
                "Hold memory",
                "Year title",
                "Fade to black",
                "Year change",
                "Seamless loop",
              ])}
              {p.ending === "Hold memory" &&
                range("last", "Memory number", 1, Math.max(1, p.photos.length))}
              {p.ending === "Year change" && text("outro", "Ending text")}
            </>,
          )}
          {group(
            "Virtual camera",
            <>
              {select("mode", "Direction", modes)}
              <span className="withHelp">
                Perspective camera
                <Help name="Perspective camera" />
              </span>
              {range("startZ", "Start Z", -5, 4, 0.1)}
              {range("endZ", "End Z", 5, 28, 0.1)}
              {range("acceleration", "Acceleration", 0.5, 3, 0.05)}
              {range("speed", "Camera speed", 0.2, 1.5, 0.05)}
              {range("fov", "Field of view (°)", 35, 90)}
              {range("depth", "Depth range", 12, 32)}
              {range("driftX", "Horizontal drift", -1, 1, 0.01)}
              {range("driftY", "Vertical drift", -1, 1, 0.01)}
              {range("easing", "Camera easing", 0, 1, 0.01)}
            </>,
            true,
          )}
          {group(
            "Memory layout",
            <>
              {range("spread", "Position variation", 0, 2, 0.05)}
              {range("spacingZ", "Depth spacing", 0.5, 1.5, 0.05)}
              {range("distribution", "Depth distribution", 0.5, 2, 0.05)}
              {range("maxVisible", "Maximum visible cards", 1, 40)}
              {range("exclusion", "Central exclusion", 0, 4, 0.05)}
              {range("overlap", "Overlap allowance", 0.1, 2, 0.05)}
              {range("density", "Memory density (%)", 10, 100)}
              {range("size", "Card size", 0.5, 1.8, 0.05)}
              {range("variation", "Size variation", 0, 0.7, 0.05)}
              {range("rotation", "Rotation variation (°)", 0, 25)}
              {toggle("landscape", "Uniform landscape crop")}
              <Field
                label="Layout seed"
                value={p.seed}
                set={(seed) => set({ seed })}
                max={999999}
              />
              <button onClick={() => set({ seed: (p.seed + 1) % 1000000 })}>
                <RefreshCw />
                Regenerate layout
              </button>
            </>,
          )}
          {group(
            "Card appearance",
            <>
              {select("exit", "Exit behaviour", ["Fade", "Pass camera"])}
              {range("radius", "Corner radius (%)", 0, 30)}
              {range("opacity", "Card opacity", 0, 1, 0.01)}
              {toggle("shadow", "Soft shadow")}
              {toggle("border", "Show border")}
              {p.border && range("borderOpacity", "Border opacity", 0, 1, 0.01)}
            </>,
          )}
          {group(
            "Entrance",
            <>
              {select("entrance", "Style", entrances)}
              {p.entrance !== "Hard pop" &&
                range("reveal", "Reveal duration (s)", 0.1, 1.5, 0.01)}
              {toggle("flashes", "Photo flashes")}
              {range("batch", "Simultaneous cards", 1, 10)}
              {p.sync === "Seconds"
                ? range("interval", "Spawn interval (s)", 0, 2, 0.01)
                : range("spawnRate", "Groups per beat", 0.5, 8, 0.25)}
              {spawner(p)(Math.ceil((p.photos.length * p.density) / 100) - 1) >=
                (p.montage ? p.drop : p.end) && (
                <small>
                  Some cards are scheduled after the flight. Shorten the
                  interval or extend the duration.
                </small>
              )}
            </>,
          )}
          {group("Background", heroFields)}
          {group(
            "Typography",
            <>
              {select("font", "Font", fonts)}
              {range("titleX", "Title X", 0, 1, 0.01)}
              {range("titleY", "Title Y", 0, 1, 0.01)}
              {range("titleIn", "Entrance start (s)", 0, p.end - 0.1, 0.01)}
              {range("titleOut", "Exit fade (s)", 0.05, 2, 0.01)}
              {toggle("visible", "Show title")}
              {toggle("bigTitle", "Large montage title")}
              {toggle("characters", "Reveal characters")}
              {text("title", "Year text")}
              {text("subtitle", "Subtitle")}
              {range("fontSize", "Font size (%)", 4, 32)}
              {range("weight", "Font weight", 100, 900, 100)}
              {range("spacing", "Letter spacing (em)", -0.1, 0.3, 0.01)}
              {text("color", "Text colour")}
              {range("textOpacity", "Text opacity", 0, 1, 0.01)}
            </>,
          )}
          {group(
            "Appearance",
            <>
              {grain}
              {(["intensity", "size", "seed"] as const).map((k, i) => (
                <Field
                  key={k}
                  slider
                  label={"Grain " + k}
                  min={i === 1 ? 0.5 : 0}
                  max={[0.5, 5, 9999][i]}
                  step={[0.005, 0.1, 1][i]}
                  value={p.grain[k]}
                  set={(v) => set({ grain: { ...p.grain, [k]: v } })}
                />
              ))}
              <Toggle
                label="Animated grain"
                value={p.grain.animated}
                set={(animated) => set({ grain: { ...p.grain, animated } })}
              />
              {range("vignette", "Vignette", 0, 1, 0.01)}
            </>,
          )}
        </>
      )}
    </aside>
  );
}
type Slot = "hero" | "add" | number;
let initialized = false;
const useLoading = create(() => true);
const loading = (busy: boolean) => useLoading.setState(busy);
// Materialize each texture once. Chrome can otherwise change sampling
// after drawing a decoded bitmap at different scales during seeking.
function texture(item: Memory) {
  const { width, height } = item.bitmap;
  const surface = new OffscreenCanvas(width, height);
  surface.getContext("2d")!.drawImage(item.bitmap, 0, 0);
  return { ...item, bitmap: surface.transferToImageBitmap() };
}
function prepare(items: Memory[], repeat = false) {
  const result: Memory[] = [];
  try {
    for (const item of items) {
      result.push(texture(item));
      if (!repeat) item.bitmap.close();
    }
    if (repeat)
      for (const item of items)
        result.push({ ...texture(item), id: -item.id! });
    return result;
  } catch (error) {
    for (const item of result) item.bitmap.close();
    throw error;
  } finally {
    for (const item of items) if (item.bitmap.width) item.bitmap.close();
  }
}
function change(photos: Memory[]) {
  set((p) => ({
    photos,
    last: Math.min(p.last, photos.length || 1),
    selection: p.selection.filter((id) => photos.some((m) => m.id === id)),
  }));
}
export default function Editor({ picker }: { picker: ReactNode }) {
  if (
    typeof OffscreenCanvas === "undefined" ||
    typeof createImageBitmap === "undefined"
  )
    return (
      <div className="quick recap">
        <header>
          <div>
            <h1>Year Recap</h1>
            {picker}
          </div>
        </header>
        <p role="alert">
          This browser cannot render the recap. Open this page in a recent
          version of Chrome or Edge with OffscreenCanvas and image decoding
          enabled.
        </p>
      </div>
    );
  return <Workspace picker={picker} />;
}
function Workspace({ picker }: { picker: ReactNode }) {
  const project = useRecap(),
    { photos, hero, loop, format } = project;
  const [advanced, mode] = useState(false),
    [exporting, showExport] = useState(false);
  const history = historyState();
  const [selected, selectClip] = useState<number | "hero">();
  const busy = useLoading(),
    [error, message] = useState("");
  const input = useRef<HTMLInputElement>(null),
    slot = useRef<Slot>("add");
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        busy ||
        e.target instanceof HTMLInputElement ||
        document.querySelector("dialog[open]") ||
        !(e.ctrlKey || e.metaKey)
      )
        return;
      if (["z", "y"].includes(e.key.toLowerCase())) {
        e.preventDefault();
        restore(e.shiftKey || e.key.toLowerCase() === "y");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [busy]);
  const demo = photos.length > 0 && photos.every((photo) => !photo.file);
  useEffect(() => {
    if (initialized) return;
    let active = true;
    samples()
      .then((items) => {
        const all = prepare(items, true);
        if (!active) {
          all.forEach((i) => i.bitmap.close());
          return;
        }
        set({ hero: all.shift(), photos: all });
        resetHistory();
      })
      .catch(() => message("Add photos to start."))
      .finally(() => {
        if (active) {
          initialized = true;
          loading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);
  function pick(target: Slot) {
    slot.current = target;
    input.current!.multiple = target === "add";
    input.current!.click();
  }
  async function add(files: File[], target: Slot) {
    const tracks = files.filter(isAudio);
    if (tracks.length > 1) return message("Choose one soundtrack at a time.");
    if (tracks.length) {
      message("");
      const panel = document
        .querySelector(".recap .controlsRail input[type=file]")
        ?.closest("details");
      if (panel) panel.open = true;
      void loadSoundtrack(tracks[0]);
      files = files.filter((file) => !isAudio(file));
    }
    if (busy || !files.length) return;
    const base = demo ? [] : photos;
    if (target === "add" && files.length + base.length > 40)
      return message("Choose up to " + (40 - base.length) + " more memories.");
    loading(true);
    message("");
    try {
      const decoded = await importMedia(
        target === "add" ? files : files.slice(0, 1),
        target === "hero" ? 2400 : 960,
      );
      const fresh = prepare(decoded);
      if (target === "hero") {
        const sound = useRecap.getState().heroSound;
        set({ hero: fresh[0], heroSound: undefined });
        release(sound);
      } else
        change(
          target === "add"
            ? [...base, ...fresh]
            : photos.map((item, i) => (i === target ? fresh[0] : item)),
        );
    } catch (e) {
      message(String(e));
    } finally {
      loading(false);
    }
  }
  return (
    <div
      className={"quick recap" + (advanced ? " pro" : "")}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void add(Array.from(e.dataTransfer.files), "add");
      }}
    >
      <header>
        <div>
          <h1>Year Recap</h1>
          {picker}
        </div>
        <button disabled={busy || !history.undo} onClick={() => restore()}>
          Undo
        </button>
        <button disabled={busy || !history.redo} onClick={() => restore(true)}>
          Redo
        </button>
        <button onClick={() => mode(!advanced)}>
          {advanced ? "Quick mode" : "Advanced Editor"}
        </button>
        <button
          className="primary"
          disabled={busy || !photos.length}
          onClick={() => {
            pausePreview();
            showExport(true);
          }}
        >
          Export video
        </button>
        <button
          disabled={busy || photos.length === 40}
          onClick={() => pick("add")}
        >
          <Plus />
          {busy ? "Loading…" : "Import memories"}
        </button>
      </header>
      <input
        hidden
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime,.mov"
        onChange={(e) => {
          void add(Array.from(e.target.files ?? []), slot.current);
          e.target.value = "";
        }}
      />
      {error && <p role="alert">{error}</p>}
      <div className="workspace">
        <div className="monitor">
          <TemplatePreview
            format={project.framed ? "9:16" : format}
            count={photos.length}
            connect={connect}
            loop={loop}
            toggleLoop={() => set({ loop: !loop })}
          />
          {!advanced && project.audio && <Timeline />}
          {!advanced && !project.audio && <DecodeNotice />}
        </div>
        <div className="controlsRail">
          <Inspector key={String(advanced)} advanced={advanced} />
          <div className="recapActions">
            <button onClick={() => mode(!advanced)}>
              {advanced ? "Back to quick mode" : "Open advanced editor"}
            </button>
            <button
              className="primary"
              disabled={busy || !photos.length}
              onClick={() => {
                pausePreview();
                showExport(true);
              }}
            >
              Export
            </button>
          </div>
        </div>
        <div className="mediaRail">
          <section className="heroPanel">
            <h2>
              Hero background
              <Help name="Hero background" />
            </h2>
            <div className="row">
              {hero && (
                <>
                  <img src={hero.thumb} alt={hero.name} />
                  <small>
                    {hero.clip
                      ? "Video · " + hero.clip.duration.toFixed(1) + "s"
                      : "Photo"}
                  </small>
                  <button onClick={() => selectClip("hero")}>
                    Adjust framing
                  </button>
                </>
              )}
              <button disabled={busy} onClick={() => pick("hero")}>
                {hero ? "Replace background" : "Import background"}
              </button>
              {hero && (
                <button
                  title="Remove background"
                  disabled={busy}
                  onClick={() => {
                    set({ hero: undefined, heroSound: undefined });
                    release(project.heroSound);
                  }}
                >
                  <Trash2 />
                </button>
              )}
            </div>
          </section>
          <section className="library">
            <div className="row">
              <h2>
                Memories <small>{photos.length} / 40</small>
              </h2>
              <button
                disabled={busy || photos.length < 2}
                onClick={() => change(shuffle(photos))}
              >
                <Shuffle />
                Randomize
              </button>
              <button
                disabled={busy || !photos.length}
                onClick={() => change([])}
              >
                Clear
              </button>
              <button
                disabled={busy || photos.length < 2}
                onClick={() => change(colourSort(photos))}
              >
                Auto Arrange
              </button>
            </div>
            <p>
              {demo ? "Import to replace the samples. " : ""}Drop 10–40 photos
              and videos here. Select a memory to adjust framing or trim. Drag
              to reorder. All media stays on this device.
            </p>
            <div className="photos">
              {photos.map((photo, i) => (
                <div
                  className="card"
                  key={i}
                  onDrop={(e) => {
                    const from = e.dataTransfer.getData("application/recap");
                    if (from && !busy) {
                      e.stopPropagation();
                      e.preventDefault();
                      change(move(photos, +from, i));
                    }
                  }}
                >
                  <button
                    className="thumb"
                    disabled={busy}
                    draggable
                    onDragStart={(e) =>
                      e.dataTransfer.setData("application/recap", String(i))
                    }
                    onClick={() => {
                      selectClip(photo.id);
                    }}
                  >
                    <img draggable={false} src={photo.thumb} alt={photo.name} />
                    <b>{i + 1}</b>
                    {!photo.clip && <span className="duration">Photo</span>}
                    {photo.clip && (
                      <span className="duration">
                        ▶ {photo.clip.duration.toFixed(1)}s
                      </span>
                    )}
                  </button>
                  <div className="actions">
                    <button
                      title="Move earlier"
                      disabled={busy || !i}
                      onClick={() => change(move(photos, i, i - 1))}
                    >
                      <ArrowLeft />
                    </button>
                    <button
                      title="Move later"
                      disabled={busy || i === photos.length - 1}
                      onClick={() => change(move(photos, i, i + 1))}
                    >
                      <ArrowRight />
                    </button>
                    <button
                      title={photo.clip ? "Replace video" : "Replace photo"}
                      disabled={busy}
                      onClick={() => pick(i)}
                    >
                      <Replace />
                    </button>
                    <button
                      title={photo.clip ? "Remove video" : "Remove photo"}
                      disabled={busy}
                      onClick={() => change(photos.filter((v) => v !== photo))}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
        {advanced && <Timeline advanced />}
      </div>
      <details className="closing">
        <summary>Closing montage media</summary>
        <p>
          Select memories in the order you want them to appear. Clear the
          selection to use all memories.
        </p>
        <div className="order">
          {photos.map((m, i) => (
            <button
              key={m.id}
              aria-pressed={project.selection.includes(m.id!)}
              onClick={() =>
                set({
                  order: "Subset",
                  selection: project.selection.includes(m.id!)
                    ? project.selection.filter((id) => id !== m.id)
                    : [...project.selection, m.id!],
                })
              }
            >
              <img width="38" src={m.thumb} alt="" />
              {i + 1}
            </button>
          ))}
        </div>
      </details>
      {!advanced && (
        <section className="guide">
          <h2>Create a better recap</h2>
          <div>
            {[
              [
                "Choose a strong background",
                "Start with a steady cinematic shot. Leave the centre clear for your subject.",
              ],
              [
                "Collect meaningful memories",
                "Mix portraits, wide landscapes, small details and short moving clips.",
              ],
              [
                "Build depth and rhythm",
                "Space cards across depth layers and let new memories arrive on the beat.",
              ],
              [
                "Finish with impact",
                "Cut rapidly on the drop. Check the final sequence in Phone mode with Insta UI on.",
              ],
            ].map(([name, body]) => (
              <div key={name}>
                <h3>{name}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </section>
      )}
      {selected !== undefined && (
        <Adjust selected={selected} close={() => selectClip(undefined)} />
      )}
      {exporting && (
        <Suspense fallback={<p>Loading export…</p>}>
          <Export
            recap={project}
            advanced={advanced}
            close={() => showExport(false)}
          />
        </Suspense>
      )}
      <TooltipLayer />
    </div>
  );
}

function DecodeNotice() {
  const message = notice();
  return message ? <p role="status">{message}</p> : null;
}
function Adjust({
  selected,
  close,
}: {
  selected: number | "hero";
  close: () => void;
}) {
  const p = useRecap(),
    hero = selected === "hero",
    item = hero ? p.hero : p.photos.find((m) => m.id === selected);
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    pausePreview();
  }, []);
  useEffect(() => {
    if (!item || !canvas.current) return;
    const c = canvas.current,
      pool = new PreviewPool();
    const draw = () => {
      void renderYearRecapFrame(
        hero
          ? { ...p, photos: [], visible: false, framed: false }
          : {
              ...p,
              hero: item,
              photos: [],
              visible: false,
              framed: false,
              x: item.x,
              y: item.y,
              zoom: item.zoom,
              dim: 0,
              push: 0,
              blur: 0,
              brightness: 1,
              crop: "Cover",
              build: 0.001,
            },
        hero ? Math.min(playhead, p.flight) : 0.01,
        c,
        "preview",
        pool,
      );
    };
    pool.refresh = draw;
    draw();
    return () => pool.dispose();
  }, [item, p, hero]);
  if (!item) return null;
  const aspect = item.aspect || 1;
  const [w, h] =
    hero || p.landscape
      ? formats[hero ? p.format : "16:9"]
      : [Math.min(1080, 1080 * aspect), Math.min(1080, 1080 / aspect)];
  return (
    <dialog
      className="adjust"
      aria-label="Adjust framing"
      ref={dialog}
      onCancel={close}
    >
      <div className="row">
        <h3>{hero ? "Hero background" : "Memory framing"}</h3>
        <button className="primary" onClick={close}>
          Done
        </button>
      </div>
      <canvas
        ref={canvas}
        width={Math.max(1, Math.round(w / 2))}
        height={Math.max(1, Math.round(h / 2))}
      />
      <div className="settings">
        {hero ? (
          <Inspector advanced background />
        ) : (
          <>
            {(["x", "y", "zoom"] as const).map((k, i) => (
              <Field
                key={k}
                label={["Horizontal position", "Vertical position", "Zoom"][i]}
                slider
                min={i === 2 ? 1 : 0}
                max={i === 2 ? 4 : 1}
                step={0.01}
                value={item[k]}
                set={(v) =>
                  set({
                    photos: p.photos.map((m) =>
                      m === item ? { ...m, [k]: v } : m,
                    ),
                  })
                }
              />
            ))}
            {item.clip && <ClipTools item={item} />}
          </>
        )}
      </div>
    </dialog>
  );
}
