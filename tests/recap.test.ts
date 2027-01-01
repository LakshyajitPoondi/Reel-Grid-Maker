import test from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  arrange,
  held,
  mixShapes,
  montagePlan,
  phase,
  project,
  cameraAt,
  modes,
  entrances,
  type MemoryPlane,
} from "../src/recap/scene.ts";
import { visibleCards } from "../src/recap/render.ts";
import { formats, type Photo, type Format } from "../src/project.ts";
const p = {
  ...initial,
  photos: Array.from(
    { length: 40 },
    () => ({ bitmap: { width: 800, height: 600 } }) as Photo,
  ),
};
test("Perspective and clipping boundaries", () => {
  const camera = { ...cameraAt(p, 0), fov: 90 };
  const plane: MemoryPlane = {
    position: { x: 1, y: 0, z: 4 },
    mediaId: 0,
    width: 1,
    height: 2,
    roll: 0,
    spawnTime: 0,
    revealDuration: 1,
  };
  const view = (z: number, x = 1) =>
    project({ ...plane, position: { x, y: 0, z } }, camera, 1920, 1080);
  assert.ok(Math.abs(view(4)!.width - 135) < 1e-9);
  assert.equal(view(4)!.width, view(8)!.width * 2);
  assert.equal(view(4)!.x - 960, 2 * (view(8)!.x - 960));
  for (const z of [-5, 0, camera.near, camera.far, 50])
    assert.equal(view(z), undefined);
  assert.equal(view(4, 20), undefined);
  assert.ok(view(4, 7.2));
});
test("Seeded layout and timestamp-only camera paths", () => {
  assert.deepEqual(arrange(p), arrange({ ...p }));
  assert.notDeepEqual(arrange(p), arrange({ ...p, seed: 1 }));
  assert.equal(arrange({ ...p, density: 50 }).length, 20);
  for (const mode of modes) {
    const q = { ...p, mode };
    const start = cameraAt(q, 3.5).position,
      end = cameraAt(q, 12).position;
    assert.equal(
      Math.sign(end.z - start.z),
      mode === "Gentle drift" ? 0 : mode === "Reverse flight" ? -1 : 1,
    );
    assert.deepEqual(cameraAt(q, 3.5).position, start);
  }
});
test("Depth order, deterministic entrances and culling across formats", () => {
  for (const format of Object.keys(formats) as Format[]) {
    for (const entrance of entrances) {
      const q = { ...p, format, entrance };
      const at = (time: number) =>
        visibleCards(
          q,
          time,
          ...(formats[format] as readonly [number, number]),
        );
      assert.equal(at(1).length, 0);
      const a = at(5);
      assert.ok(a.length >= 5);
      for (let t = 3.5; t <= 12; t += 0.25) {
        const cards = at(t);
        assert.ok(cards.length > 0);
        cards.forEach((card, i) => {
          assert.ok(!i || cards[i - 1].depth > card.depth);
          assert.ok(card.width > 0 && card.height > 0 && card.opacity <= 1);
        });
      }
      assert.deepEqual(at(5), a);
    }
  }
});

const mixed = (shapes: number[]) => ({
  ...initial,
  photos: shapes.map((aspect, id) => ({ id: id + 1, aspect }) as Photo),
});
test("Vertical and square memories fly but never fill the frame", () => {
  const shapes = [0.5625, 1.5, 1, 1.78, 0.75, 1.33, 0.8, 1.6];
  const base = mixed(shapes);
  for (const order of ["Shuffle", "Memory order", "Subset", "Custom"])
    for (const layout of ["Full frame", "Auto Mix"]) {
      const q = { ...base, order, layout, selection: [1, 3, 4] };
      const ids = montagePlan(q).flatMap((c) => c.ids);
      assert.ok(ids.length);
      assert.ok(ids.every((i) => shapes[i] > 1));
      assert.ok(
        montagePlan({ ...q, wideOnly: false })
          .flatMap((c) => c.ids)
          .some((i) => shapes[i] <= 1),
      );
    }
  for (let last = 1; last <= 8; last++)
    assert.ok(shapes[held({ ...base, last })!] > 1);
  // Thinning the flight must not drop a memory that has nowhere else to go.
  const flown = arrange({ ...base, density: 30 }).map((c) => c.mediaId);
  assert.deepEqual(
    flown.filter((i) => shapes[i] <= 1),
    [0, 2, 4, 6],
  );
  assert.equal(flown.length, 6);
});
test("Without horizontal memories the flight runs to the ending", () => {
  const q = mixed([0.5625, 0.75, 1]);
  assert.deepEqual(montagePlan(q), []);
  assert.equal(phase(q, q.drop + 1), "Flight");
  assert.deepEqual(
    cameraAt(q, q.drop + 1),
    cameraAt({ ...q, montage: false }, q.drop + 1),
  );
});
test("Cards keep their shape and extreme ones stay readable", () => {
  for (const [aspect, shown] of [
    [0.5625, 0.5625],
    [0.8, 0.8],
    [1.78, 1.78],
    [6, 2.4],
    [0.2, 0.45],
  ]) {
    const [card] = arrange(mixed([aspect]));
    assert.ok(Math.abs(card.width / card.height - shown) < 1e-9);
  }
});
test("Mixing shapes spreads them evenly and keeps every memory", () => {
  const { photos } = mixed([0.5, 0.5, 0.5, 1.5, 1.5, 1.5]);
  const result = mixShapes(photos);
  assert.deepEqual(new Set(result), new Set(photos));
  for (let i = 0; i < 6; i += 2)
    assert.notEqual(result[i].aspect, result[i + 1].aspect);
});
