import { Help, TooltipLayer } from "./Help";
import { Guide } from "./Guide";
import { lazy, Suspense } from "react";
const Advanced = lazy(() => import("./Advanced"));
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  LockKeyhole,
  Plus,
  ArrowLeft,
  ArrowRight,
  Trash2,
  Replace,
  Palette,
  Shuffle,
  Undo2,
  GripVertical,
  Images,
  Crop as CropIcon,
} from "lucide-react";
import { load, samples } from "./engine/imageManager";
import { timing } from "./engine/timing";
import { fits, move, shuffle } from "./engine/quick";
import { analyzePhoto } from "./engine/tiles";
import { colourSort } from "./engine/colour";
import { useProject, update, undo, useHistory } from "./store";
import type { Photo } from "./project";
import { Controls } from "./Controls";
import { Preview } from "./Preview";
import { Crop } from "./Crop";
import "./style.css";
import "./studio.css";

import { creative } from "./engine/editorial";
useProject.setState(creative(useProject.getState(), "Analog Editorial"));
function seek(index: number, extra = 0) {
  window.dispatchEvent(
    new CustomEvent("photo-seek", {
      detail: (timing(useProject.getState()).scenes[index]?.begin ?? 0) + extra,
    }),
  );
}
let gridInitialized = false;
function GridTransitions() {
  const [advanced, mode] = useState(false),
    [panel, show] = useState("Inspector");
  const photos = useProject((s) => s.photos);
  const [busy, setBusy] = useState(true),
    [error, message] = useState(""),
    [editing, edit] = useState<number | null>(null);
  const [selected, select] = useState<number>();
  const canUndo = useHistory((s) => s.undo);
  const [drag, highlight] = useState<number | null>(null),
    [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    replace = useRef<number | null>(null);
  const demo = photos.length > 0 && photos.every((p) => !p.file);
  useEffect(() => {
    if (gridInitialized) {
      setBusy(false);
      return;
    }
    let active = true;
    samples()
      .then((photos) => {
        if (active) {
          gridInitialized = true;
          useProject.setState({ photos });
          seek(0, 0.56);
        } else photos.forEach((p) => p.bitmap.close());
      })
      .catch(() => message("Samples unavailable. Add your own photos."))
      .finally(() => setBusy(false));
    return () => {
      active = false;
    };
  }, []);
  function change(next: Photo[], index = 0) {
    message("");
    update({ photos: next });
    select(next[index]?.id);
    seek(index);
  }
  function pick(index: number | null = null) {
    replace.current = index;
    input.current!.multiple = index === null;
    input.current?.click();
  }
  async function add(files: File[], index: number | null) {
    if (busy || !files.length) return;
    const base = demo && index === null ? [] : photos;
    if (index === null && !fits(base.length, files.length)) {
      message(
        "Up to 20 photos per reel. You can add " +
          (20 - base.length) +
          " more.",
      );
      return;
    }
    setBusy(true);
    message("");
    try {
      const fresh = await load(files);
      if (index === null) change([...base, ...fresh], base.length);
      else
        change(
          base.map((p, i) => (i === index ? fresh[0] : p)),
          index,
        );
    } catch {
      message(
        "Could not read the selection. Choose valid JPEG, PNG, WebP or AVIF photos.",
      );
    } finally {
      setBusy(false);
    }
  }
  function reorder(i: number, j: number) {
    if (!busy && i !== j && j >= 0 && j < photos.length) {
      change(move(photos, i, j), j);
      requestAnimationFrame(() =>
        document
          .querySelectorAll(".card")
          [j]?.scrollIntoView({ block: "nearest", inline: "nearest" }),
      );
    }
  }
  return (
    <div
      className={(advanced ? "studio " : "quick ") + (over ? "dropping" : "")}
      data-panel={panel}
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes("Files")) setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        if (e.defaultPrevented) return;
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files);
        if (
          files.length === 1 &&
          (files[0].type.startsWith("audio/") ||
            /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(files[0].name))
        )
          window.dispatchEvent(
            new CustomEvent("audio-drop", { detail: files[0] }),
          );
        else void add(files, null);
      }}
    >
      <header>
        <div>
          <h1>Grid Studio</h1>
          <TemplatePicker />
          {!advanced && (
            <>
              <p>
                Turn your photos into beat-synchronized grid transitions.
                Create, customize and export your reel directly from your
                browser.
              </p>
              <small>
                <LockKeyhole />
                Your photos and audio stay on this device.
              </small>
            </>
          )}
        </div>
        {advanced && <button onClick={() => mode(false)}>Quick mode</button>}
        <button
          className="primary"
          disabled={busy || photos.length === 20}
          onClick={() => pick()}
        >
          <Plus />
          {busy ? "Loading…" : "Add photos"}
        </button>
      </header>
      <input
        ref={input}
        hidden
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/avif"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          void add(
            replace.current === null ? files : files.slice(0, 1),
            replace.current,
          );
          e.target.value = "";
        }}
      />
      {(error ||
        (!busy && !demo && photos.length > 0 && photos.length < 5)) && (
        <p role="alert">
          {error || "Add " + (5 - photos.length) + " more to reach 5 photos."}
        </p>
      )}
      <div className="workspace">
        <Preview add={() => pick()} busy={busy} />
        <Controls
          advanced={advanced}
          open={() => {
            mode(true);
            window.scrollTo(0, 0);
          }}
        />
      </div>
      <section className="library">
        <div className="row">
          <h2>
            <Images />
            Photos <small>{photos.length} / 20</small>
          </h2>
          <button hidden={advanced} disabled={busy || !canUndo} onClick={undo}>
            <Undo2 />
            Undo
          </button>
          <div className="withHelp">
            <button
              data-help="Auto Arrange"
              disabled={busy || photos.length < 2}
              onClick={() => {
                const p = useProject.getState();
                const items = photos.map((photo) => {
                  const a = analyzePhoto(p, photo);
                  const color = [0, 1, 2].map(
                    (k) =>
                      a.colors.reduce((sum, v) => sum + v[k], 0) /
                      a.colors.length,
                  );
                  return {
                    photo,
                    features: [...photo.features, ...color, a.spread],
                  };
                });
                change(colourSort(items).map((x) => x.photo));
              }}
            >
              <Palette />
              Auto Arrange
            </button>
            <Help name="Auto Arrange" />
          </div>
          <button
            disabled={busy || photos.length < 2}
            onClick={() => change(shuffle(photos))}
          >
            <Shuffle />
            Randomize
          </button>
          <button disabled={busy || !photos.length} onClick={() => change([])}>
            <Trash2 />
            Remove all
          </button>
        </div>

        <div className="photos">
          {photos.map((p, i) => (
            <div
              className={
                "card " +
                (selected === p.id ? "selected " : "") +
                (drag === i ? "target" : "")
              }
              data-index={i}
              key={i}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes("Files")) {
                  e.preventDefault();
                  highlight(i);
                }
              }}
              onDrop={(e) => {
                const source = e.dataTransfer.getData("application/grid-index");
                if (source) {
                  e.stopPropagation();
                  highlight(null);
                  reorder(+source, i);
                }
              }}
            >
              <button
                className="thumb"
                disabled={busy}
                draggable={!busy}
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/grid-index", String(i));
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => highlight(null)}
                onClick={() => {
                  select(p.id);
                  seek(i);
                  edit(i);
                }}
                aria-label={"Adjust photo " + (i + 1)}
              >
                <img draggable={false} src={p.thumb} alt={p.name} />
                <CropIcon className="crop-icon" />
                <b>{String(i + 1).padStart(2, "0")}</b>
              </button>
              <span
                className="grip"
                aria-hidden="true"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  highlight(i);
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const card = document
                    .elementFromPoint(e.clientX, e.clientY)
                    ?.closest<HTMLElement>(".card");
                  if (card) highlight(Number(card.dataset.index));
                }}
                onPointerUp={() => {
                  if (drag !== null) reorder(i, drag);
                  highlight(null);
                }}
                onPointerCancel={() => highlight(null)}
              >
                <GripVertical />
              </span>
              <div className="actions">
                <button
                  title="Move earlier"
                  disabled={busy || !i}
                  onClick={() => reorder(i, i - 1)}
                >
                  <ArrowLeft />
                </button>
                <button
                  title="Move later"
                  disabled={busy || i === photos.length - 1}
                  onClick={() => reorder(i, i + 1)}
                >
                  <ArrowRight />
                </button>
                <button
                  title="Replace photo"
                  disabled={busy}
                  onClick={() => pick(i)}
                >
                  <Replace />
                </button>
                <button
                  title="Remove photo"
                  disabled={busy}
                  onClick={() =>
                    change(
                      photos.filter((x) => x !== p),
                      Math.max(0, Math.min(i, photos.length - 2)),
                    )
                  }
                >
                  <Trash2 />
                </button>
              </div>
            </div>
          ))}
          {photos.length < 20 && (
            <button className="add" disabled={busy} onClick={() => pick()}>
              <Plus />
              Add photos
            </button>
          )}
        </div>
        <p role="status">
          {demo
            ? "Adding photos replaces the sample reel. "
            : photos.length === 20
              ? "20-photo limit reached. "
              : ""}
          Add 5–20 photos. Drag to rearrange them, or use Auto Arrange to place
          visually similar photographs next to one another. Select a photo to
          adjust its framing.
        </p>
      </section>
      {!advanced && <Guide />}
      <TooltipLayer />
      {advanced && (
        <Suspense fallback={<p>Loading editor…</p>}>
          <Advanced panel={panel} show={show} crop={edit} busy={busy} />
        </Suspense>
      )}{" "}
      {editing !== null && (
        <Crop
          photo={photos[editing]}
          cancel={() => edit(null)}
          save={(p) => {
            change(
              photos.map((v, i) => (i === editing ? p : v)),
              editing,
            );
            edit(null);
          }}
        />
      )}
    </div>
  );
}
const templates = {
  grid: { label: "Grid Reel Maker", Editor: GridTransitions },
  "year-recap": {
    label: "Year Recap",
    Editor: lazy(() => import("./recap/Editor")),
  },
};
function route(): keyof typeof templates | "library" {
  const id = location.hash.slice(1) || location.pathname.split("/")[1];
  return id === "year-recap" || id === "grid" ? id : "library";
}
function navigate(path: string) {
  history.pushState(null, "", path);
  window.dispatchEvent(new Event("popstate"));
}
function TemplatePicker() {
  return (
    <nav className="picker">
      <button onClick={() => navigate("/")}>Templates</button>
      <select
        aria-label="Template"
        value={route()}
        onChange={(e) => navigate("/" + e.target.value)}
      >
        {Object.entries(templates).map(([id, item]) => (
          <option value={id} key={id}>
            {item.label}
          </option>
        ))}
      </select>
    </nav>
  );
}
function Library() {
  return (
    <div className="catalog">
      <header>
        <img src="/grid.svg" width="32" alt="" />
        Grid Studio
      </header>
      <h1>Choose a template</h1>
      <div className="catalogItems">
        {Object.entries(templates).map(([id, item]) => (
          <article key={id}>
            <div className={"sample " + id} aria-hidden>
              {Array.from({ length: 6 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    backgroundPosition:
                      (i % 3) * 50 + "% " + Math.floor(i / 3) * 100 + "%",
                  }}
                />
              ))}
              {id === "year-recap" && <strong>2026</strong>}
            </div>
            <h2>{item.label}</h2>
            <p>
              {id === "grid"
                ? "Turn photos into a reel with moving tiles and beat-matched transitions."
                : "Fly through floating photos and clips, then cut to a closing montage."}
            </p>
            <button className="primary" onClick={() => navigate("/" + id)}>
              Open Editor
            </button>
          </article>
        ))}
      </div>
      <small>
        <LockKeyhole />
        Your media stays on this device.
      </small>
    </div>
  );
}
function App() {
  const [current, select] = useState(route);
  useEffect(() => {
    const change = () => {
      select(route());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    window.addEventListener("popstate", change);
    return () => {
      window.removeEventListener("popstate", change);
      window.removeEventListener("hashchange", change);
    };
  }, []);
  if (current === "library") return <Library />;
  const { Editor } = templates[current];
  return (
    <Suspense fallback={<p>Loading editor…</p>}>
      <Editor picker={<TemplatePicker />} />
    </Suspense>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
