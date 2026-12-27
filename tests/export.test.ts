import test from "node:test";
import assert from "node:assert/strict";
import {
  frameCount,
  us,
  configs,
  recommend,
  size,
  valid,
  rates,
} from "../src/export/settings.ts";
import { region, prepare } from "../src/export/sound.ts";
import { formats, type Format } from "../src/project.ts";
import type { Track } from "../src/engine/audio.ts";
const settings = {
  width: 1080,
  height: 1920,
  fps: 30,
  bitrate: 12000000,
  start: 0.1,
  end: 1.1,
  webm: false,
  audioRate: 192000,
};
test("Exclusive end rounds partial frames up without accumulating drift", () => {
  for (const fps of rates) {
    assert.equal(frameCount({ ...settings, fps }), fps);
    assert.equal(frameCount({ ...settings, fps, end: 1.1001 }), fps + 1);
    assert.equal(us(fps * 3600, fps), 3600e6);
    assert.equal(us(2, 30), 66667);
  }
});
test("All 20 presets preserve composition geometry", () => {
  for (const format of Object.keys(formats) as Format[])
    for (const n of [720, 1080, 1440, 2160]) {
      const [width, height] = size(format, n);
      assert.equal(Math.min(width, height), n);
      assert(valid({ ...settings, width, height }, format, 2));
    }
  assert(!valid({ ...settings, width: 1081 }, "9:16", 2));
  assert(!valid({ ...settings, end: 3 }, "9:16", 2));
  assert(!valid({ ...settings, start: 1.1 }, "9:16", 2));
});
test("Codec profile and level account for size and throughput", () => {
  assert.equal(configs(settings)[0].codec, "avc1.420028");
  assert.equal(
    configs({ ...settings, width: 3840, height: 2160, fps: 60 })[0].codec,
    "avc1.420034",
  );
  assert.equal(configs({ ...settings, webm: true })[0].codec, "vp8");
});
test("Recommendations scale with motion, detail and grain", () => {
  const base = recommend(1080, 1920, 30, "High", false);
  assert(base > recommend(1080, 1920, 30, "Standard", false));
  assert(base < recommend(1080, 1920, 60, "High", false));
  assert(base < recommend(1080, 1920, 30, "High", true));
  assert(base < recommend(2160, 3840, 30, "High", false));
});
test("Trim plus composition offset maps to absolute samples and stops at the end of the song", () => {
  const a = { start: 2.25, end: 3 } as Track;
  assert.deepEqual(region(settings, a, 48000), {
    first: 112800,
    length: 31200,
  });
  assert.equal(region({ ...settings, start: 1 }, a, 44100).length, 0);
  const buffer = {
    sampleRate: 48000,
    numberOfChannels: 1,
    copyFromChannel(data: Float32Array, c: number, start: number) {
      assert.equal(c, 0);
      assert.equal(start, 112800);
      data.fill(0.5);
    },
  } as AudioBuffer;
  const audio = prepare(buffer, a, settings);
  assert.equal(audio.channels[0].length, 31200);
  assert.equal(audio.channels[0][0], 0.5);
});
