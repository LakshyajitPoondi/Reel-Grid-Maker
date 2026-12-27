import test from "node:test";
import assert from "node:assert/strict";
import { dimensions, densities } from "../src/engine/grid.ts";
import { speeds, move, fits, transition } from "../src/engine/quick.ts";
import { features, colourSort } from "../src/engine/colour.ts";
import { noise } from "../src/engine/grain.ts";
import { placement } from "../src/engine/renderer.ts";
test("vertical density and speed presets", () => {
  assert.deepEqual(
    Object.values(densities).map((n) => dimensions("9:16", n)),
    [
      [3, 5],
      [5, 9],
      [8, 14],
      [9, 16],
    ].map(([cols, rows]) => ({ cols, rows })),
  );
  assert.deepEqual(
    Object.values(speeds).map((s) => Math.round((s.duration + s.hold) * 100)),
    [380, 250, 125],
  );
  for (let i = 0; i < 20; i++)
    assert.notEqual(transition("Auto mix", i), transition("Auto mix", i + 1));
});
test("partial imports, limit and non-destructive moves", () => {
  assert.ok(fits(0, 4) && fits(4, 1) && fits(5, 15));
  assert.ok(!fits(1, 20) && !fits(20, 1));
  const a = [1, 2, 3, 4, 5];
  assert.deepEqual(move(a, 0, 3), [2, 3, 4, 1, 5]);
  assert.deepEqual(move(move(a, 4, 1), 1, 4), a);
});
test("perceptual order connects nearby shades and distinguishes quadrants", () => {
  const gray = (v: number) => [v, v, v, 255];
  const samples = [10, 190, 50, 240, 100].map((v) => ({
    v,
    features: features(new Uint8ClampedArray(Array(4).fill(gray(v)).flat()), 2),
  }));
  const sorted = colourSort(samples);
  assert.deepEqual(sorted, colourSort(samples.reverse()));
  assert.ok(
    sorted.every((s, i) => !i || Math.abs(s.v - sorted[i - 1].v) <= 90),
  );
  const spatial = (values: number[]) =>
    features(new Uint8ClampedArray(values.flatMap(gray)), 2);
  assert.notDeepEqual(spatial([0, 0, 255, 255]), spatial([255, 255, 0, 0]));
});
test("grain is seeded, neutral and monochrome", () => {
  const a = noise(10, true);
  assert.deepEqual(a, noise(10, true));
  assert.notDeepEqual(a, noise(11, true));
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) {
    assert.equal(a[i], a[i + 1]);
    assert.equal(a[i], a[i + 2]);
    sum += a[i];
  }
  assert.ok(Math.abs((sum * 4) / a.length - 127.5) < 2);
});
test("zoom and crop offsets anchor to the frame", () => {
  assert.deepEqual(
    placement(100, 200, 200, 100, "Cover", { zoom: 2, x: 1, y: 0 }),
    { x: -700, y: -0, w: 800, h: 400 },
  );
  assert.equal(
    placement(100, 200, 200, 100, "Contain", { zoom: 1, x: 0, y: 1 }).y,
    150,
  );
});
