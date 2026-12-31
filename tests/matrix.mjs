import { createServer } from "vite";
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { wav } from "./sound.mjs";
const dir = mkdtempSync(join(tmpdir(), "grid-matrix-"));
const server = await createServer({
  server: { host: "127.0.0.1", port: 5195, hmr: false },
});
await server.listen();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0] + "grid");
  await page.locator(".photos img").first().waitFor();
  // Compare decoded MP4 frames with bare renders while preview chrome is visible.
  await page.getByLabel("Insta UI", { exact: true }).check();
  await page.locator(".social").waitFor();
  await page.locator("input[accept^=audio]").setInputFiles(wav(120));
  await page.getByText("pulse-120.wav").first().waitFor();
  await page.evaluate(async () => {
    const { load } = await import("/src/engine/imageManager.ts");
    const canvas = new OffscreenCanvas(2560, 1920),
      c = canvas.getContext("2d");
    const files = [];
    for (let i = 0; i < 20; i++) {
      const g = c.createLinearGradient(0, 0, 2560, 1920);
      g.addColorStop(0, "hsl(" + i * 18 + " 65% 24%)");
      g.addColorStop(1, "hsl(" + (i * 18 + 130) + " 55% 84%)");
      c.fillStyle = g;
      c.fillRect(0, 0, 2560, 1920);
      c.fillStyle = "#fafafa";
      c.font = "700px Arial";
      c.fillText("G" + i, 620, 1300);
      files.push(
        new File(
          [await canvas.convertToBlob({ type: "image/jpeg" })],
          i + ".jpg",
          { type: "image/jpeg" },
        ),
      );
    }
    window.photos = await load(files);
  });
  for (const config of [
    ["1:1", 720, 24],
    ["3:2", 720, 60],
    ["2:3", 1080, 30],
    ["9:16", 1080, 30],
    ["16:9", 1080, 60],
    ["4:3", 720, 24],
    ["4:5", 1440, 25],
    ["3:4", 720, 50],
    ["9:16", 2160, 30],
    ["16:9", 2160, 60],
  ]) {
    const result = await page.evaluate(async ([format, short, fps]) => {
      const { useProject } = await import("/src/store.ts");
      const { run } = await import("/src/export/run.ts");
      const { renderFrame } = await import("/src/engine/renderer.ts");
      const { size, recommend, probe } =
        await import("/src/export/settings.ts");
      const p = useProject.getState();
      const project = {
        ...p,
        engine: ["1:1", "3:2", "2:3"].includes(format) ? p.engine : undefined,
        output: { ...p.output, fps },
        format,
        photos: window.photos,
        grid: { ...p.grid, rows: 16, cols: 12 },
        audio: { ...p.audio, start: 0.25, volume: 0.45 },
        pattern: "Custom",
        custom: [
          [191, 190],
          [80, 27],
        ],
        overrides: {
          1: { pattern: "Outward ripple" },
          2: { pattern: "Seeded random" },
        },
        grain: { ...p.grain, intensity: 0.12 },
        timing: {
          ...p.timing,
          mode: "Fixed",
          duration: ["1:1", "3:2", "2:3"].includes(format) ? 0.15 : 0.1,
          hold: 0.025,
          loop: true,
        },
      };
      const [width, height] = size(format, short);
      const settings = {
        width,
        height,
        fps,
        bitrate: recommend(width, height, fps, "High", true),
        start: 0,
        end: short === 2160 ? 0.25 : short === 1080 ? 2.5 : 0.5,
        webm: false,
        audioRate: 192000,
      };
      try {
        await probe(settings);
      } catch {
        return null;
      }
      const t = performance.now();
      const pending = run(
        project,
        settings,
        new AbortController().signal,
        () => {},
      );
      const first = project.pattern;
      project.pattern = "Checkerboard";
      const blob = await pending;
      project.pattern = first;
      const ms = performance.now() - t;
      const index = Math.round((project.engine ? 0.15 : 0.08) * fps);
      const canvas = new OffscreenCanvas(width, height);
      renderFrame(index / fps, project, canvas);
      const target = new OffscreenCanvas(90, 120),
        ctx = target.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(canvas, 0, 0, 90, 120);
      const pixels = Array.from(ctx.getImageData(0, 0, 90, 120).data).filter(
        (_, i) => i % 4 !== 3,
      );
      window.file = blob;
      return {
        ms,
        width,
        height,
        index,
        pixels,
        frames: Math.ceil(settings.end * fps),
        size: blob.size,
        heap: performance.memory?.usedJSHeapSize,
      };
    }, config);
    if (!result) {
      console.log("Unsupported", config);
      continue;
    }
    const download = page.waitForEvent("download");
    await page.evaluate(() => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(window.file);
      a.download = "test.mp4";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    const path = join(dir, "matrix.mp4");
    await (await download).saveAs(path);
    const { pixels, index, width, height, frames, ...metrics } = result;
    const info = JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_streams",
        "-of",
        "json",
        path,
      ]),
    ).streams;
    assert.equal(info[0].width, width);
    assert.equal(info[0].height, height);
    assert.equal(+info[0].nb_frames, frames);
    assert.equal(info[1].codec_name, "aac");
    const actual = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-xerror",
      "-i",
      path,
      "-vf",
      "select=eq(n\\," + index + "),scale=90:120",
      "-frames:v",
      "1",
      "-pix_fmt",
      "rgb24",
      "-f",
      "rawvideo",
      "-",
    ]);
    const mae =
      pixels.reduce((sum, n, i) => sum + Math.abs(n - actual[i]), 0) /
      pixels.length;
    console.log(
      config,
      frames,
      metrics,
      "RGB mean absolute error",
      mae.toFixed(2),
    );
    assert(mae < 9);
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(dir, { recursive: true });
}
