import { isAudio } from "./engine/audio";
import { Help, TooltipLayer } from "./Help";
import { Guide } from "./Guide";
import { lazy, Suspense } from "react";
const Advanced = lazy(() => import("./Advanced"));
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  Trash2,
  Replace,
  Undo2,
  Redo2,
  GripVertical,
  Crop as CropIcon,
} from "lucide-react";
import { load, samples } from "./engine/imageManager";
import { timing } from "./engine/timing";
import { fits, move, shuffle } from "./engine/quick";
import { analyzePhoto } from "./engine/tiles";
import { colourSort } from "./engine/colour";
import { useProject, update, undo, redo, useHistory } from "./store";
import type { Photo } from "./project";
import { Controls } from "./Controls";
import { Preview } from "./Preview";
import { Crop } from "./Crop";
import "./style.css";
import "./studio.css";
import "./ui.css";
import { Header } from "./Header";
import { Home } from "./Home";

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
  const history = useHistory();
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
  const addPhotos = (
    <button
      className="primary"
      disabled={busy || photos.length === 20}
      onClick={() => pick()}
    >
      {busy ? "Loading…" : "Add photos"}
    </button>
  );
  const alert = (error ||
    (!busy && !demo && photos.length > 0 && photos.length < 5)) && (
    <p role="alert">
      {error || "Add " + (5 - photos.length) + " more to reach 5 photos."}
    </p>
  );
  const library = (
    <section className="library">
      <h2>
        Photos <small>{photos.length} / 20</small>
      </h2>
      <p role="status">
        {demo
          ? "These are samples. Add 5–20 of your own photos to replace them."
          : photos.length === 20
            ? "20-photo limit reached. Remove a photo to add another."
            : "Add 5–20 photos. Drag to reorder, or select one to adjust its framing."}
      </p>
      {!advanced && alert}
      <div className="row">
        {!advanced && addPhotos}
        <button
          data-help="Auto Arrange"
          disabled={busy || photos.length < 2}
          onClick={() => {
            const p = useProject.getState();
            const items = photos.map((photo) => {
              const a = analyzePhoto(p, photo);
              const color = [0, 1, 2].map(
                (k) =>
                  a.colors.reduce((sum, v) => sum + v[k], 0) / a.colors.length,
              );
              return {
                photo,
                features: [...photo.features, ...color, a.spread],
              };
            });
            change(colourSort(items).map((x) => x.photo));
          }}
        >
          Auto arrange
        </button>
        <button
          disabled={busy || photos.length < 2}
          onClick={() => change(shuffle(photos))}
        >
          Shuffle
        </button>
        <button disabled={busy || !photos.length} onClick={() => change([])}>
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
      </div>
    </section>
  );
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
        if (files.length === 1 && isAudio(files[0]))
          window.dispatchEvent(
            new CustomEvent("audio-drop", { detail: files[0] }),
          );
        else void add(files, null);
      }}
    >
      <Header
        title="Grid reel maker"
        compact={advanced}
        actions={
          advanced ? (
            <>
              <button onClick={() => mode(false)}>Quick mode</button>
              {addPhotos}
            </>
          ) : (
            <>
              <button
                title="Undo"
                aria-label="Undo"
                disabled={busy || !history.undo}
                onClick={undo}
              >
                <Undo2 />
              </button>
              <button
                title="Redo"
                aria-label="Redo"
                disabled={busy || !history.redo}
                onClick={redo}
              >
                <Redo2 />
              </button>
              <button
                onClick={() => {
                  mode(true);
                  window.scrollTo(0, 0);
                }}
              >
                Advanced editor
              </button>
            </>
          )
        }
      >
        Turn your photos into a reel that flips tile by tile on the beat. Add
        your photos and a soundtrack, choose a look and export. Everything stays
        on this device.
      </Header>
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
      {advanced && alert}
      <div className="workspace">
        <Preview add={() => pick()} busy={busy} sample={demo} />
        <Controls advanced={advanced} photos={!advanced && library} />
      </div>
      {advanced && library}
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
const editors = {
  grid: GridTransitions,
  "year-recap": lazy(() => import("./recap/Editor")),
};
function route(): keyof typeof editors | "home" {
  const id = location.hash.slice(1) || location.pathname.split("/")[1];
  return id === "year-recap" || id === "grid" ? id : "home";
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
  if (current === "home") return <Home />;
  const Editor = editors[current];
  return (
    <Suspense fallback={<p>Loading editor…</p>}>
      <Editor />
    </Suspense>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
