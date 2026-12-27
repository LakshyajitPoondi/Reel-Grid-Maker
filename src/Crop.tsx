import { useLayoutEffect, useRef, useState } from "react";
import { formats, type Photo } from "./project";
import { photoRect, paintPhoto } from "./engine/renderer";
import { useProject } from "./store";
import { Choice } from "./Fields";
export function Crop({
  photo,
  save,
  cancel,
}: {
  photo: Photo;
  save: (p: Photo) => void;
  cancel: () => void;
}) {
  const [draft, set] = useState(photo);
  const modal = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [w, h] = formats[useProject((s) => s.format)];
  const drag = useRef({ x: 0, y: 0 });
  const { fit = "Cover" } = draft;
  const rect = photoRect(draft, w, h, fit);
  useLayoutEffect(() => {
    modal.current!.showModal();
  }, []);
  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, w, h);
    paintPhoto(ctx, draft, rect);
  });
  function shift(value: number, delta: number, space: number) {
    return Math.abs(space) < 0.5
      ? value
      : Math.min(1, Math.max(0, value + delta / space));
  }
  return (
    <dialog aria-label="Adjust photo" ref={modal} onCancel={cancel}>
      <h2>Adjust photo</h2>
      <p>Drag to reposition or use the sliders.</p>
      <canvas
        width={w}
        height={h}
        ref={canvas}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          const el = e.currentTarget;
          if (!el.hasPointerCapture(e.pointerId)) return;
          set({
            ...draft,
            x: shift(
              draft.x,
              ((e.clientX - drag.current.x) * w) / el.clientWidth,
              w - rect.w,
            ),
            y: shift(
              draft.y,
              ((e.clientY - drag.current.y) * h) / el.clientHeight,
              h - rect.h,
            ),
          });
          drag.current = { x: e.clientX, y: e.clientY };
        }}
      />
      {draft.borderCrop && (
        <label>
          <input
            type="checkbox"
            checked={!!draft.trimBorder}
            onChange={(e) => set({ ...draft, trimBorder: e.target.checked })}
          />
          Crop detected white border
        </label>
      )}
      <Choice
        options={["Cover", "Contain"]}
        value={fit}
        onChange={(fit) => set({ ...draft, fit })}
      />
      {(["zoom", "x", "y"] as const).map((k, i) => (
        <label key={k}>
          {["Zoom", "Horizontal", "Vertical"][i]}
          <input
            type="range"
            min={i ? 0 : 100}
            max={i ? 100 : 400}
            value={Math.round(draft[k] * 100)}
            onChange={(e) => set({ ...draft, [k]: +e.target.value / 100 })}
          />
          {Math.round(draft[k] * 100)}%
        </label>
      ))}
      <div className="row">
        <button
          onClick={() =>
            set({
              ...photo,
              trimBorder: false,
              rotation: 0,
              flipX: false,
              flipY: false,
              x: 0.5,
              y: 0.5,
              zoom: 1,
              fit: "Cover",
            })
          }
        >
          Reset crop
        </button>
        <button onClick={cancel}>Cancel</button>
        <button className="primary" onClick={() => save(draft)}>
          Confirm
        </button>
      </div>
    </dialog>
  );
}
