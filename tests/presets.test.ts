import test from "node:test";
import assert from "node:assert/strict";
import { initial, arrange, cameraAt, montagePlan } from "../src/recap/scene.ts";
import { visibleCards } from "../src/recap/render.ts";
import { presets, currentPreset } from "../src/recap/presets.ts";
const project = {
  ...initial,
  photos: Array.from(
    { length: 40 },
    (_, id) => ({ id, aspect: 1.4 }) as (typeof initial.photos)[number],
  ),
};
test("All presets preserve media, distinguish custom edits and yield a different scene", () => {
  const paths = new Set();
  for (const [name, settings] of Object.entries(presets)) {
    const p = { ...project, ...settings };
    assert.equal(currentPreset(p), name);
    assert.equal(p.photos, project.photos);
    assert.equal(currentPreset({ ...p, speed: 1.27 }), "Custom");
    paths.add(JSON.stringify([cameraAt(p, 7), arrange(p), montagePlan(p)]));
  }
  assert.equal(paths.size, 4);
});
test("Visibility cap retains the transition plane and maintains depth order", () => {
  const p = { ...project, ...presets["Memory Tunnel"], maxVisible: 2 };
  const cards = visibleCards(p, p.drop - 0.4, 1920, 1080);
  assert.ok(cards.some((c) => c.gate));
  assert.ok(cards.length <= 2);
  assert.ok(cards.every((c, i) => i === 0 || cards[i - 1].depth >= c.depth));
});
test("Vertical framing preserves landscape geometry and timing", () => {
  const p = { ...project, ...presets["Editor's Recap"] },
    framed = { ...p, framed: true };
  assert.deepEqual(arrange(framed), arrange(p));
  assert.deepEqual(montagePlan(framed), montagePlan(p));
  assert.ok(montagePlan(p).some((c) => c.ids.length === 3));
});

test("Photo flashes require explicit opt-in across presets", () => {
  for (const settings of Object.values(presets)) {
    const p = { ...project, ...settings };
    const cards = (flashes = p.flashes) =>
      visibleCards({ ...p, flashes }, p.build + 0.06, 1920, 1080);
    assert.ok(cards().every(c => c.flash === 0));
    assert.ok(cards(true).some(c => c.flash > 0));
  }
});

test("Default presets avoid blinking on short montage cuts", () => {
  for (const settings of Object.values(presets)) {
    const p = { ...project, ...settings, drop: 9.49 };
    const plan = montagePlan(p);
    assert.equal(p.accent, "Crossfade");
    assert.ok(plan.every((c,i)=>(plan[i+1]?.time??p.end)-c.time>=.36));
  }
});
