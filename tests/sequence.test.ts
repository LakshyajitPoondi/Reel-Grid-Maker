import assert from "node:assert/strict";
import test from "node:test";
import {
  initial,
  phase,
  spawner,
  music,
  montagePlan,
} from "../src/recap/scene.ts";
import { sourceTime, type Memory } from "../src/recap/media.ts";
import { PreviewPool } from "../src/recap/frames.ts";
import { visibleCards } from "../src/recap/render.ts";
const clip = {
  trimStart: 2,
  trimEnd: 5,
  playbackRate: 2,
  duration: 6,
  behavior: "Loop",
  poster: 0,
};
test("Clip timestamps honor speed, trims, loops, hold and freeze", () => {
  assert.equal(sourceTime(clip, -1), 2);
  assert.equal(sourceTime(clip, 0.5), 3);
  assert.equal(sourceTime(clip, 1.5), 2);
  assert.ok(
    Math.abs(sourceTime({ ...clip, behavior: "Hold" }, 3) - 4.999) < 1e-9,
  );
  assert.equal(sourceTime({ ...clip, behavior: "Freeze" }, 3), 2);
  assert.equal(sourceTime({ ...clip, trimEnd: 10 }, 2), 2);
});
const p = {
  ...initial,
  photos: Array.from(
    { length: 12 },
    (_, id) => ({ id, aspect: 1.5 }) as Memory,
  ),
};
test("Phase boundaries and disabled montage", () => {
  assert.deepEqual(
    [0, 1.5, 3.5, 9.5, 13].map((t) => phase(p, t)),
    ["Opening", "Buildup", "Flight", "Montage", "Ending"],
  );
  assert.equal(phase({ ...p, montage: false }, 12), "Flight");
  assert.deepEqual(montagePlan({ ...p, montage: false }), []);
});
test("Trimmed irregular beats retain local subdivisions and simultaneous entrances", () => {
  const q = {
    ...p,
    build: 0.1,
    drop: 0.1,
    end: 1.5,
    cuts: 2,
    offset: 0.1,
    batch: 2,
    spawnRate: 2,
    audio: {
      id: 1,
      name: "test",
      duration: 5,
      start: 1,
      end: 4,
      volume: 1,
      muted: false,
      auto: true,
      offset: 0,
      detected: { bpm: 120, markers: [1, 1.6, 2, 2.6], confidence: 1 },
    },
  };
  const times = [0.1, 0.4, 0.7, 0.9, 1.1, 1.4];
  const plan = montagePlan(q);
  assert.equal(plan.length, times.length);
  times.forEach((t, i) => {
    assert.ok(Math.abs(plan[i].time - t) < 1e-6);
    assert.ok(Math.abs(spawner(q)(2 * i + 1) - t) < 1e-6);
  });
  assert.ok(Math.abs(music({ ...q, tempo: 2 }).at(1) - 0.4) < 1e-6);
  assert.ok(Math.abs(music({ ...q, sync: "Manual" }).at(3) - 0.6) < 1e-6);
});
test("Seeded montage has distinct panels and respects selection and order", () => {
  const q = { ...p, layout: "Auto Mix" };
  assert.deepEqual(
    montagePlan({ ...p, cuts: 0.5 }).map((c) => c.time),
    [9.5, 10.5, 11.5, 12.5],
  );
  const plan = montagePlan(q);
  assert.deepEqual(plan, montagePlan({ ...q }));
  assert.notDeepEqual(plan, montagePlan({ ...q, seed: 17 }));
  assert.deepEqual(
    plan.slice(0, 4).map((v) => v.ids.length),
    [1, 2, 1, 3],
  );
  for (const cut of plan) assert.equal(cut.ids.length, new Set(cut.ids).size);
  assert.deepEqual(
    montagePlan({
      ...q,
      layout: "Three panels",
      order: "Custom",
      selection: [6, 4, 2],
    })[0].ids,
    [6, 4, 2],
  );
  assert.ok(
    montagePlan({ ...q, order: "Subset", selection: [2, 4] }).every((c) =>
      c.ids.every((id) => id === 2 || id === 4),
    ),
  );
});
test("Camera reaches full gate in world space before first cut", () => {
  const q = { ...p, transition: "Camera through memory" };
  for (const [w, h] of [
    [960, 540],
    [540, 960],
  ]) {
    const at = (t: number) => visibleCards(q, t, w, h).find((c) => c.gate)!;
    const a = at(9),
      b = at(9.49999);
    assert.ok(a.depth > b.depth && a.width < b.width);
    assert.ok(Math.abs(b.width - w) < 0.001 && Math.abs(b.height - h) < 0.001);
    assert.equal(b.mediaId, montagePlan(q)[0].ids[0]);
  }
});
test("Invisible jobs are canceled and bitmap and decoder resources released", () => {
  const pool = new PreviewPool();
  const abort = new AbortController();
  let closed = 0;
  const frame = {
    bitmap: { close: () => closed++ },
    edge: 240,
    time: 0,
    stamp: 0,
  };
  pool.cache.set("old", frame as any);
  pool.slots.push({
    reader: { close: () => closed++ },
    job: { key: "old" },
    abort,
  } as any);
  pool.update([], false);
  assert.ok(abort.signal.aborted);
  assert.equal(closed, 1);
  pool.dispose();
  assert.equal(closed, 2);
  assert.equal(pool.slots.length + pool.cache.size, 0);
});
