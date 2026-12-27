import { useState, useEffect, useRef } from "react";
import { useProject } from "./store";
import { wavePlan } from "./engine/renderer";
import { timing, frameAt } from "./engine/timing";
import { transport, playhead } from "./engine/playback";
import { Choice } from "./Fields";

export function Diagnostics() {
  const p = useProject(),
    [mode, set] = useState("Waves");
  const canvas = useRef<HTMLCanvasElement>(null),
    out = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    if (!p.photos.length) return;
    const plan = timing(p),
      { cols, rows } = p.grid;
    const ctx = canvas.current!.getContext("2d")!;
    const list = plan.scenes.map((_, i) => wavePlan(p, i, plan));
    function tick() {
      const { index, elapsed } = frameAt(p, plan, playhead);
      const s = plan.scenes[index],
        w = list[index];
      const progress = Math.round(
        100 * Math.min(1, Math.max(0, elapsed / (s.end - s.start || 1))),
      );
      out.current!.textContent =
        index +
        1 +
        " → " +
        (((index + 1) % list.length) + 1) +
        " · " +
        w.mode +
        " · " +
        (elapsed < 0 ? "Hold" : progress + "%");
      ctx.font = "16px sans-serif";
      ctx.textAlign = "center";
      w.ids.forEach((id, rank) => {
        const x = (id % cols) * 36,
          y = Math.floor(id / cols) * 36;
        const value =
          mode === "Luma"
            ? w.analysis.luma[id]
            : mode === "Order"
              ? 1 - rank / w.ids.length
              : 1 - w.wave[id] / w.times.length;
        ctx.fillStyle =
          "hsl(196 " +
          (mode === "Luma" ? 0 : 40) +
          "% " +
          (value * 82 + 8) +
          "%)";
        ctx.fillRect(x, y, 35, 35);
        ctx.fillStyle = value > 0.52 ? "black" : "white";
        ctx.fillText(
          String(
            mode === "Luma"
              ? Math.round(value * 100)
              : mode === "Order"
                ? rank + 1
                : w.wave[id] + 1,
          ),
          x + 18,
          y + 23,
        );
        if (elapsed >= w.starts[id] && elapsed < w.starts[id] + w.fade) {
          ctx.strokeStyle = "#ff9d42";
          ctx.lineWidth = 3;
          ctx.strokeRect(x + 2, y + 2, 31, 31);
        }
      });
    }
    tick();
    transport.addEventListener("tick", tick);
    return () => transport.removeEventListener("tick", tick);
  }, [p, mode]);
  return (
    <>
      <Choice
        options={["Waves", "Order", "Luma"]}
        value={mode}
        onChange={set}
      />
      <output ref={out} />
      <canvas
        aria-label="Live tile analysis"
        ref={canvas}
        width={p.grid.cols * 36}
        height={p.grid.rows * 36}
        style={{ width: "100%", maxHeight: 350, objectFit: "contain" }}
      />
    </>
  );
}
