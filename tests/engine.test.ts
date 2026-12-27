import test from "node:test";
import assert from "node:assert/strict";
import { formats, type Format, type Project } from "../src/project.ts";
import { dimensions, densities, geometry, valid } from "../src/engine/grid.ts";
import { patterns, sequence } from "../src/engine/patterns.ts";
import { timing, cues, position } from "../src/engine/timing.ts";
import { placement } from "../src/engine/renderer.ts";
import { useProject } from "../src/store.ts";
const p: Project = { ...useProject.getState(), photos: Array(5) };
test("grid validation", () => {
  for (const [r, c] of [
    [0, 1],
    [1, -1],
    [3, 65],
    [1.5, 2],
    [193, 1],
    [Infinity, 1],
  ])
    assert.equal(valid(r, c), false);
  assert.throws(
    () => geometry("4:3", { ...p.grid, rows: 12, cols: 17 }),
    RangeError,
  );
});
for (const format of Object.keys(formats) as Format[]) {
  test(
    format + " presets cover canvas, square mode preserves proportions",
    () => {
      const [w, h] = formats[format];
      for (const n of Object.values(densities)) {
        const g = { ...p.grid, ...dimensions(format, n) };
        const tiles = geometry(format, g);
        assert.ok(tiles.length <= 192);
        assert.ok(
          Math.abs(tiles.reduce((sum, t) => sum + t.w * t.h, 0) - w * h) <
            0.001,
        );
        const square = geometry(format, {
          ...g,
          square: true,
          padding: 11,
          gapX: 4,
          gapY: 7,
        });
        assert.ok(
          square.every(
            (t) =>
              t.w === t.h &&
              t.x >= 10.99 &&
              t.y >= 10.99 &&
              t.x + t.w <= w - 10.99 &&
              t.y + t.h <= h - 10.99,
          ),
        );
      }
    },
  );
}
for (const [r, c] of [
  [1, 1],
  [1, 192],
  [192, 1],
  [5, 7],
  [12, 16],
  [8, 3],
]) {
  test("all patterns visit each tile once " + r + "×" + c, () => {
    assert.ok(valid(r, c));
    for (const pattern of patterns) {
      const order = sequence(r, c, pattern, 123);
      assert.deepEqual(order, sequence(r, c, pattern, 123));
      assert.deepEqual(
        order.flat().sort((a, b) => a - b),
        Array.from({ length: r * c }, (_, i) => i),
      );
    }
  });
}
test("directions and seed", () => {
  assert.deepEqual(
    sequence(2, 3, "Counterclockwise spiral", 0).flat(),
    [0, 3, 4, 5, 2, 1],
  );
  assert.deepEqual(sequence(2, 3, "Top right ↙", 0), [
    [2],
    [1, 5],
    [0, 4],
    [3],
  ]);
  assert.notDeepEqual(
    sequence(5, 3, "Seeded random", 1),
    sequence(5, 3, "Seeded random", 2),
  );
});
test("fixed, loop, nonloop and BPM schedules", () => {
  assert.equal(timing(p).total, 12.5);
  assert.equal(position(13, 12.5, true), 0.5);
  assert.equal(position(13, 12.5, false), 12.5);
  const bpm: Project = {
    ...p,
    timing: { ...p.timing, mode: "BPM", loop: false },
  };
  assert.equal(timing(bpm).total, 13);
  bpm.timing.byTiles = true;
  bpm.timing.tiles = 5;
  bpm.grid = { ...p.grid, rows: 2, cols: 6 };
  assert.equal(timing(bpm).duration, 1.5);
  assert.deepEqual(
    cues(sequence(2, 6, "Sequential", 1), bpm).starts,
    [0.25, 0.25, 0.25, 0.25, 0.25, 0.75, 0.75, 0.75, 0.75, 0.75, 1.25, 1.25],
  );
});
test("mixed aspect cover and contain", () => {
  for (const [w, h] of [
    [200, 100],
    [100, 200],
    [125, 125],
  ]) {
    for (const fit of ["Cover", "Contain"] as const) {
      const rect = placement(300, 400, w, h, fit, { x: 0.5, y: 0.5, zoom: 1 });
      assert.equal(rect.w / rect.h, w / h);
      assert.equal(rect.x * 2 + rect.w, 300);
      assert.ok(
        fit === "Cover"
          ? rect.w >= 300 && rect.h >= 400
          : rect.w <= 300 && rect.h <= 400,
      );
    }
  }
});
