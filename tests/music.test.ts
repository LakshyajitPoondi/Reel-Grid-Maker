import test from "node:test";
import assert from "node:assert/strict";
import { beatMap, cues, timing, interval } from "../src/engine/timing.ts";
import { readClock, songTime } from "../src/engine/clock.ts";
import { useProject } from "../src/store.ts";
import type { Project, Photo } from "../src/project.ts";
const base = useProject.getState();
const p: Project = {
  ...base,
  photos: Array(5).fill({} as Photo),
  audio: {
    name: "test",
    id: 1,
    auto: false,
    start: 0.32,
    end: 15,
    duration: 15,
    volume: 1,
    muted: false,
    offset: 0.1,
  },
  timing: { ...base.timing, mode: "BPM", hold: 0 },
};
test("manual beats preserve phase through trim and signed offsets", () => {
  assert.equal(interval(120), 0.5);
  for (const offset of [-0.1, 0.1]) {
    const map = beatMap(120, { ...p.audio!, offset });
    const n = map.ceiling(0);
    for (let i = 0; i < 500; i++)
      assert.ok(
        Math.abs(
          songTime(map.at(i + n), 0.32, 999) - ((i + n) * 0.5 + offset),
        ) < 1e-9,
      );
  }
  assert.equal(songTime(18, 2, 12), 12);
});
test("density independent scheduling and fractional batches", () => {
  for (const cols of [2, 12]) {
    const q = { ...p, grid: { ...p.grid, rows: 16, cols } };
    assert.ok(Math.abs(timing(q).total - 10.28) < 1e-8);
    for (const tiles of [0.25, 0.5, 1, 2, 4, 8, 11]) {
      const r = { ...q, timing: { ...q.timing, byTiles: true, tiles } };
      const order = Array.from(
        { length: cols * 16 },
        (_, i) => cols * 16 - i - 1,
      );
      const { starts } = cues([order], r);
      order.forEach((id, i) =>
        assert.ok(
          Math.abs(
            starts[id] -
              Math.floor(i / Math.max(1, tiles)) * 0.5 * Math.max(1, 1 / tiles),
          ) < 1e-8,
        ),
      );
    }
  }
});
test("variable intervals use local subdivisions, holds and final stop", () => {
  const q = {
    ...p,
    audio: {
      ...p.audio!,
      auto: true,
      start: 0,
      offset: 0,
      detected: { bpm: 120, markers: [0, 0.4, 1, 1.45, 2], confidence: 0.9 },
    },
    timing: { ...p.timing, beats: 2, loop: false },
  };
  assert.deepEqual(cues([[0], [1], [2], [3]], q).starts, [0, 0.2, 0.4, 0.7]);
  assert.equal(timing(q).scenes[2].begin, 2);
  assert.equal(
    timing({ ...q, timing: { ...q.timing, hold: 0.2 } }).scenes[0].start,
    0.4,
  );
});
test("absolute clock after hours, seek and wrap", () => {
  for (let i = 0; i < 36000; i++)
    assert.equal(
      readClock(100 + i * 0.5, 100, 3, 14, true),
      (3 + i * 0.5) % 14,
    );
  assert.equal(readClock(10000, 50, 2, 12, false), 12);
});
import { addPeaks, analyzer, detect } from "../src/engine/analysis.ts";
test("peaks include transients across chunk boundaries", () => {
  const peaks = new Float32Array(3);
  addPeaks(new Float32Array([0, -1, 0]), peaks, 0, 6);
  addPeaks(new Float32Array([0.5, -0.25, 0]), peaks, 3, 6);
  assert.deepEqual([...peaks], [1, 0.5, 0.25]);
});
test("phase adjustments move the entire sequence in the requested direction", () => {
  for (const offset of [-0.05, 0.05]) {
    const q = {
      ...p,
      audio: { ...p.audio!, offset, start: 0 },
      timing: { ...p.timing, hold: 1 },
    };
    timing(q).scenes.forEach(({ start }, i) =>
      assert.ok(Math.abs(start - (1 + i * 3 + offset)) < 1e-8),
    );
  }
});
import { reliable } from "../src/engine/audio.ts";
function fixture(bpm: number, irregular = false) {
  const rate = 16000,
    pcm = new Float32Array(40 * rate);
  for (
    let t = 3.13, i = 0;
    t < 39;
    t += irregular
      ? [0.34, 0.71, 0.59, 0.42, 0.89, 0.31, 0.8][i++ % 7]
      : 60 / bpm
  ) {
    for (let j = 0; j < 1800; j++)
      pcm[Math.round(t * rate) + j] = Math.sin(j * 0.035) * Math.exp(-j / 390);
  }
  const a = analyzer(rate, pcm.length);
  a.push([pcm]);
  return detect(a.flux)!;
}
test("tempo and phase through quiet intro", () => {
  for (const bpm of [60, 90, 120, 128, 174, 210]) {
    const d = fixture(bpm);
    console.log(bpm, d.bpm, d.confidence, d.markers[0]);
    assert.ok(Math.abs(d.bpm - bpm) < 0.2 && d.confidence >= reliable);
    d.markers.forEach((v, i) =>
      assert.ok(Math.abs(v - 3.13 - (i * 60) / bpm) < 0.015),
    );
  }
});
test("irregular rhythm and silence are uncertain", () => {
  assert.equal(detect(new Float32Array(3200)), undefined);
  const d = fixture(120, true);
  console.log("irregular", d.confidence);
  assert.ok(d.confidence < reliable);
});
test("onset tracking follows a drifting pulse over sustained tones and offbeat transients", () => {
  const rate = 16000,
    pcm = new Float32Array(rate * 32);
  for (let i = 0; i < pcm.length; i++)
    pcm[i] = 0.06 * Math.sin(i * 0.17) + 0.035 * Math.sin(i * 0.28);
  const beats: number[] = [];
  for (let t = 0.35; t < 31; t += 0.5 + 0.012 * Math.sin(t * 0.56)) {
    beats.push(t);
    const k = Math.round(rate * t);
    for (let i = 0; i < 1800; i++) {
      pcm[k + i] += 0.8 * Math.sin(i * 0.028) * Math.exp(-i / 440);
      pcm[k + i + 4000] += 0.09 * Math.sin(i * 1.5) * Math.exp(-i / 95);
    }
  }
  const a = analyzer(rate, pcm.length);
  for (let i = 0; i < pcm.length; i += 30017)
    a.push([pcm.subarray(i, i + 30017)]);
  const d = detect(a.flux)!;
  console.log("drifting", d.bpm, d.confidence, d.markers.length, beats.length);
  assert.equal(d.markers.length, beats.length);
  assert.ok(d.markers.every((v, i) => Math.abs(v - beats[i]) < 0.015));
});
