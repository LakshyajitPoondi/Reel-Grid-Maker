import test from "node:test";
import assert from "node:assert/strict";
import { initial, cameraAt } from "../src/recap/scene.ts";
import { visibleCards, approach } from "../src/recap/render.ts";
import { presets } from "../src/recap/presets.ts";
import { aacConfig, mp4 } from "../src/export/mp4.ts";
const hex = (s: string) => Uint8Array.from(Buffer.from(s, "hex"));
// Returned by Chrome's Media Foundation AAC encoder on Windows at 44.1 kHz.
const windows = hex(
  "038080802200000004808080144014001800000000000000000005808080021210068080800102",
);
test("AAC configuration is unwrapped from a Windows ES descriptor", () => {
  assert.deepEqual([...aacConfig(windows, 44100)], [0x12, 0x10]);
  assert.deepEqual([...aacConfig(hex("1190"), 48000)], [0x11, 0x90]);
  assert.deepEqual(
    [...aacConfig(hex("119056e500"), 48000)],
    [...hex("119056e500")],
  );
  for (const broken of [undefined, hex(""), hex("0000"), hex("0380808022")]) {
    assert.deepEqual([...aacConfig(broken, 48000)], [0x11, 0x90]);
    assert.deepEqual([...aacConfig(broken, 44100)], [0x12, 0x10]);
  }
});
test("Muxed audio never embeds the wrapper", async () => {
  const packet = { data: new Uint8Array(8), time: 0, key: true };
  const blob = mp4(
    {
      width: 1920,
      height: 1080,
      fps: 30,
      start: 0,
      end: 1,
      bitrate: 1e7,
      webm: false,
      audioRate: 192000,
    },
    { packets: [packet], config: new Uint8Array([1, 66, 0, 40]) },
    { packets: [packet], config: windows, rate: 44100, length: 1024, delay: 0 },
  );
  const file = Buffer.from(await blob.arrayBuffer());
  const esds = file.subarray(file.indexOf("esds"));
  assert.ok(esds.includes(Buffer.from([5, 2, 0x12, 0x10])));
  assert.ok(!esds.includes(Buffer.from([0x03, 0x80, 0x80, 0x80])));
});
const project = {
  ...initial,
  photos: Array.from(
    { length: 24 },
    (_, id) => ({ id, aspect: 1.4 }) as (typeof initial.photos)[number],
  ),
};
test("The camera eases into the flight and reaches the montage evenly", () => {
  for (const settings of Object.values(presets)) {
    const p = { ...project, ...settings };
    const speed = (t: number) =>
      (cameraAt(p, t + 1e-4).position.z - cameraAt(p, t).position.z) / 1e-4;
    assert.ok(speed(p.flight) < 0.05);
    // No step between neighbouring frames, including across the cut.
    for (let t = p.flight; t < p.drop + 0.4; t += 1 / 60)
      assert.ok(Math.abs(speed(t + 1 / 60) - speed(t)) < 0.2, "at " + t);
    if (p.transition !== "Camera through memory") continue;
    let last = 0,
      rate = 0;
    for (let t = approach(p) + 1 / 60; t < p.drop; t += 1 / 60) {
      const gate = visibleCards(p, t, 1920, 1080).find((c) => c.gate)!;
      if (last) {
        const next = gate.width / last;
        assert.ok(next >= 1 && next < 1.06, "growth " + next);
        if (rate) assert.ok(Math.abs(next - rate) < 0.01);
        rate = next;
      }
      last = gate.width;
    }
  }
});
