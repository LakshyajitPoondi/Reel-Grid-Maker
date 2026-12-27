import test from "node:test";
import assert from "node:assert/strict";
import { useProject, update, undo, redo } from "../src/store.ts";
import { complete, order, resolve, progress } from "../src/engine/motion.ts";
import { configuration, restore } from "../src/presets.ts";
import { timing, cues, beatMap } from "../src/engine/timing.ts";
import { modify, markers } from "../src/engine/markers.ts";
import { photoRect, paintPhoto } from "../src/engine/renderer.ts";
import type { Project, Photo } from "../src/project.ts";
const p: Project = { ...useProject.getState(), photos: Array(3).fill({}) };
test("custom assignments sanitize invalid ids and preserve simultaneous groups", () => {
  const groups = complete(
    [
      [191, 4],
      [4, -1, 192],
      [5, 1],
    ],
    192,
  );
  assert.deepEqual(groups.slice(0, 2), [
    [191, 4],
    [5, 1],
  ]);
  assert.equal(new Set(groups.flat()).size, 192);
  assert.equal(groups.flat().length, 192);
});
test("overrides schedule only the selected scene and respect reverse", () => {
  const q: Project = {
    ...p,
    overrides: {
      1: {
        pattern: "Sequential",
        animation: { reverse: true },
        timing: { hold: 0.25, duration: 0.5 },
      },
    },
  };
  assert.equal(resolve(q, 0).pattern, resolve(p, 0).pattern);
  assert.deepEqual(order(q, 1)[0], [44]);
  const plan = timing(q);
  assert.deepEqual(
    plan.scenes.map((s) => s.begin),
    [0, 2.5, 3.25],
  );
  assert.equal(plan.total, 5.75);
  assert.equal(cues(order(q, 1), q, 1).starts[44], 0.25 / 45);
});
test("editing markers preserves original and interpolates local subdivisions", () => {
  const a = {
    id: 1,
    auto: true,
    volume: 1,
    muted: false,
    name: "local",
    duration: 2,
    start: 0,
    end: 2,
    offset: 0,
    detected: { markers: [0, 0.5, 1, 1.5], confidence: 1, bpm: 120 },
  };
  const list = markers(a, 120),
    edits = modify(list, 1, 0.4, 2);
  assert.equal(modify(edits, -1, 0.401, 2), edits);
  assert.equal(modify(edits, 0, -1, 2), edits);
  assert.equal(modify(edits, 1, null, 2).length, 3);
  assert.equal(a.detected.markers[1], 0.5);
  assert.equal(beatMap(120, { ...a, edits }).at(1.5), 0.7);
  const q: Project = {
    ...p,
    audio: { ...a, edits },
    timing: {
      ...p.timing,
      mode: "BPM",
      hold: 0,
      byTiles: true,
      tiles: 1,
      subdivision: 2,
    },
  };
  assert.deepEqual(cues([[0, 1, 2, 3]], q).starts, [0, 0.2, 0.4, 0.7]);
});
test("easing is deterministic with exact boundaries", () => {
  for (const ease of [
    "Linear",
    "Ease in",
    "Ease out",
    "Ease in-out",
  ] as const) {
    assert.equal(progress(-1, 0.2, ease), 0);
    assert.equal(progress(0.25, 0.2, ease), 1);
    assert.equal(progress(0.12, 0.2, ease), progress(0.12, 0.2, ease));
    assert.equal(progress(0, 0, ease), 1);
  }
});
test("quarter turns use swapped dimensions and flip on the display axis", () => {
  const photo = {
    bitmap: { width: 100, height: 200 },
    rotation: 90,
    flipY: true,
    x: 0.5,
    y: 0.5,
    zoom: 1,
  } as Photo;
  const rect = photoRect(photo, 400, 200, "Cover");
  assert.deepEqual(rect, { x: 0, y: 0, w: 400, h: 200 });
  const calls: unknown[] = [];
  const ctx = new Proxy(
    {},
    {
      get:
        (_, k) =>
        (...args: unknown[]) =>
          calls.push([k, ...args]),
    },
  );
  paintPhoto(ctx as CanvasRenderingContext2D, photo, rect);
  assert.deepEqual(calls.slice(2, 4), [
    ["scale", 1, -1],
    ["rotate", Math.PI / 2],
  ]);
});
test("undo restores invalidated sequences and ignores out-of-range grids", () => {
  update({ custom: [[0]], pattern: "Custom" });
  update({ grid: { ...p.grid, cols: 192 } });
  assert.equal(useProject.getState().grid.cols, 5);
  update({ grid: { ...p.grid, cols: 6 } });
  assert.equal(useProject.getState().custom.length, 0);
  undo();
  assert.equal(useProject.getState().pattern, "Custom");
  redo();
  assert.equal(useProject.getState().grid.cols, 6);
});
test("preset round trip excludes soundtrack, media and output", () => {
  const data = configuration({
    ...p,
    overrides: { 0: { pattern: "Sequential" } },
  });
  const parsed = restore(JSON.stringify(data));
  assert.deepEqual(parsed, data);
  for (const key of ["audio", "photos", "output"]) assert.ok(!(key in parsed));
});
