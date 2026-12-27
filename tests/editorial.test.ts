import test from "node:test";
import assert from "node:assert/strict";
import { useProject } from "../src/store.ts";
import {
  styles,
  creative,
  cut,
  revise,
  modes,
  autoGrid,
} from "../src/engine/editorial.ts";
import { describe, rankTiles } from "../src/engine/tiles.ts";
import { timing, frameAt } from "../src/engine/timing.ts";
import { detectBorder } from "../src/engine/borders.ts";
import { waves } from "../src/engine/waves.ts";
import type { Photo, Project } from "../src/project.ts";
const base = useProject.getInitialState();
function project(n = 5): Project {
  return {
    ...base,
    ...creative(base, "Analog Editorial"),
    photos: Array.from({ length: n }, (_, id) => ({ id }) as Photo),
  };
}
test("uniform fallback ignores slight grain while pastel and saturated tiles retain structure", () => {
  const ramp = (v: number) =>
    describe(
      Array.from({ length: 192 }, (_, i) => [0.65 + i * v, 0, 0]),
      16,
    );
  const flat = ramp(0),
    pastel = ramp(0.00035);
  assert.equal(pastel.uniform, false);
  const c = cut(project(), 0);
  const rank = (b: typeof flat) => rankTiles(flat, b, c, 16).ids;
  assert.deepEqual(rank(flat), rank(ramp(0.000001)));
  assert.notDeepEqual(rank(flat), rank(pastel));
  for (const mode of modes) {
    const result = rankTiles(flat, pastel, { ...c, mode }, 16);
    assert.deepEqual(result, rankTiles(flat, pastel, { ...c, mode }, 16));
    assert.equal(new Set(result.ids).size, 192);
  }
  const bright = rankTiles(
    flat,
    pastel,
    { ...c, mode: "Bright First", bias: 1, shuffle: 0 },
    16,
  );
  const dark = rankTiles(
    flat,
    pastel,
    { ...c, mode: "Dark First", bias: 0, shuffle: 0 },
    16,
  );
  assert.equal(bright.ids[0], 191);
  assert.equal(dark.ids[0], 0);
  const colors = flat.colors.slice();
  colors[88] = [0.65, 0.26, -0.14];
  assert.equal(
    rankTiles(flat, describe(colors, 16), { ...c, mode: "Difference" }, 16)
      .ids[0],
    88,
  );
});
test("each tile flips once with holds and bounded frame budgets", () => {
  for (const n of [1, 2, 5, 144, 192])
    for (let steps = 2; steps <= 8; steps++)
      for (let frames = 1; frames <= 75; frames++) {
        const ids = [...Array(n).keys()].reverse();
        const w = waves(ids, { ...cut(project(), 0), steps }, frames, 24);
        assert.equal(w.starts.length, n);
        assert.equal(new Set(w.wave).size, w.times.length);
        w.times.forEach((t, i) => {
          if (i) assert.ok(t > w.times[i - 1] + w.fade * 24);
          assert.ok(t + w.fade * 24 <= frames);
        });
        for (const i of ids) assert.equal(w.starts[i], w.times[w.wave[i]] / 24);
      }
});
test("absolute beat centers and wrapped pair across rates and lengths", () => {
  for (const n of [5, 20])
    for (const fps of [24, 25, 30, 50, 60])
      for (const bpm of [80, 117, 136.7, 225]) {
        const p = project(n);
        p.timing = { ...p.timing, bpm };
        p.output = { ...p.output, fps };
        const plan = timing(p);
        assert.equal(plan.total, Math.round(((n * 120) / bpm) * fps) / fps);
        assert.equal(frameAt(p, plan, 0).index, n - 1);
        assert.deepEqual(frameAt(p, plan, 0), frameAt(p, plan, plan.total));
        plan.scenes.forEach((s, i) => {
          assert.equal(
            Math.floor(((s.start + s.end) * fps) / 2 + 1e-6),
            Math.round(((i + 1) * fps * 120) / bpm),
          );
          if (i) assert.ok(plan.scenes[i - 1].end <= s.start);
          if (bpm === 80 && fps === 24)
            assert.equal(Math.round((s.end - s.start) * fps), 29);
        });
      }
});
test("locks and pair seeds survive regeneration, presets and moves", () => {
  let p = project();
  p = { ...p, ...revise(p, 1, { locked: true }) };
  const prev = p.photos.map((_, i) => cut(p, i));
  for (const i of [2, -1]) {
    p = { ...p, ...revise(p, i, "regenerate") };
    assert.deepEqual(cut(p, 1), prev[1]);
    if (i === 2) assert.deepEqual(cut(p, 0), prev[0]);
    assert.notEqual(cut(p, 2).seed, prev[2].seed);
  }
  for (const style of Object.keys(styles) as (keyof typeof styles)[]) {
    p = { ...p, ...creative(p, style) };
    assert.deepEqual(cut(p, 1), prev[1]);
  }
  assert.deepEqual(cut({ ...p, photos: p.photos.slice(1) }, 0), prev[1]);
  assert.deepEqual(autoGrid("4:3"), { cols: 16, rows: 12 });
});
test("explicit cuts follow edited beats and the signed offset", () => {
  const p = project();
  const times = [0, 0.51, 1.03, 1.54, 2.12, 2.6, 3, 3.48, 3.92, 4.48, 5];
  p.timing = { ...p.timing, loop: false };
  p.audio = {
    id: 1,
    name: "markers",
    duration: 6,
    start: 0,
    end: 6,
    volume: 1,
    auto: false,
    muted: false,
    offset: -0.05,
    edits: times.map((time) => ({ time, kind: "user" })),
  };
  const plan = timing(p);
  for (let i = 0; i < 4; i++) {
    const s = plan.scenes[i];
    const center = Math.floor((s.start + s.end) * 15 + 1e-6);
    assert.equal(center, Math.round((times[2 * i + 2] - 0.05) * 30));
  }
  assert.equal(frameAt(p, plan, 0).index, 0);
  assert.equal(frameAt(p, plan, plan.total).index, 4);
  assert.equal(plan.scenes.at(-1)!.start, plan.total);
});
test("wave weighting reserves the final hit and snaps inner flips", () => {
  const config = { ...cut(project(), 0), steps: 5 };
  const ids = Array.from({ length: 100 }, (_, i) => i);
  const w = waves(ids, config, 40, 24, [10, 20, 30]);
  assert.deepEqual(w.times, [0, 8, 18, 28, 36]);
  assert.deepEqual(
    w.times.map((_, i) => w.wave.filter((n) => n === i).length),
    [20, 25, 20, 15, 20],
  );
});
test("border detection requires a complete white matte", () => {
  const n = 100,
    data = new Uint8ClampedArray(n * n * 4).fill(255);
  assert.equal(detectBorder(data, n), undefined);
  for (let y = 5; y < 95; y++) data.fill(50, (y * n + 5) * 4, (y * n + 95) * 4);
  assert.deepEqual(detectBorder(data, n), Array(4).fill(0.055));
  data.fill(0, 0, 400);
  assert.equal(detectBorder(data, n), undefined);
});
