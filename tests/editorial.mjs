import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync } from "node:fs";

const dir = mkdtempSync(join(tmpdir(), "editorial-"));
const server = await createServer({
  server: { host: "127.0.0.1", port: 5198, hmr: false },
});
await server.listen();
const origin = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 840 },
  });
  const errors = [];
  page.on("request", (r) => {
    if (
      r.method() !== "GET" ||
      ![origin, "data:", "blob:"].some((u) => r.url().startsWith(u))
    )
      errors.push(r.url());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin + "grid", { timeout: 90000 });
  await page.locator(".photos img").first().waitFor();
  const label = (name) => page.getByLabel(name, { exact: true }),
    click = (name) => page.getByRole("button", { name, exact: true }).click();
  assert.equal(await label("Creative preset").inputValue(), "Analog Editorial");
  for (const v of [
    "Minimal",
    "Dramatic Contrast",
    "Rhythmic",
    "Analog Editorial",
  ])
    await label("Creative preset").selectOption(v);
  await label("BPM").fill("80");
  await click("Open advanced editor");
  await click("Animation");
  await label("Apply to").selectOption({ index: 1 });
  await label("Frame rate").selectOption("24");
  await label("Live diagnostics").check();
  await click("View transition midpoint");
  await label("Lock transition").check();
  const seed = await label("Seed").inputValue();
  await label("Apply to").selectOption({ index: 0 });
  await click("Regenerate unlocked");
  await label("Apply to").selectOption({ index: 1 });
  assert.equal(await label("Seed").inputValue(), seed);
  await label("Lock transition").uncheck();
  await click("Regenerate");
  assert.notEqual(await label("Seed").inputValue(), seed);
  await click("Reset to preset");
  if (process.env.CHECK_UI)
    await page.screenshot({ path: "node_modules/editorial.png" });
  page.on("console", (m) => console.log(m.text()));
  const download = page.waitForEvent("download", { timeout: 120000 });
  const expected = await page.evaluate(async () => {
    const { useProject } = await import("/src/store.ts");
    const { renderFrame, wavePlan } = await import("/src/engine/renderer.ts");
    const { timing } = await import("/src/engine/timing.ts");
    const { run } = await import("/src/export/run.ts");
    const { load } = await import("/src/engine/imageManager.ts");
    const p = useProject.getState();
    const out = new OffscreenCanvas(540, 960),
      ctx = out.getContext("2d", { willReadFrequently: true });
    const small = new OffscreenCanvas(90, 160),
      c = small.getContext("2d", { willReadFrequently: true });
    c.imageSmoothingQuality = "high";
    function pixels(frame, q = p) {
      renderFrame(frame / 24, q, out);
      c.drawImage(out, 0, 0, 90, 160);
      return Array.from(c.getImageData(0, 0, 90, 160).data).filter(
        (_, i) => i % 4 !== 3,
      );
    }
    function same(a, b) {
      if (a.some((x, i) => x !== b[i])) throw Error("unstable frame");
    }
    const plan = timing(p);
    if (plan.total !== 9) throw Error("wrong duration");
    const frames = [0, 11, 25, 36, 40, 52, 105, 210, 215];
    const result = frames.map((i) => pixels(i));
    same(pixels(216), result[0]);
    for (const i of frames.keys()) same(pixels(frames[i]), result[i]);
    const files = [];
    for (let i = 0; i < 5; i++) {
      const canvas = new OffscreenCanvas(i % 2 ? 360 : 480, 480),
        brush = canvas.getContext("2d");
      brush.fillStyle = "white";
      brush.fillRect(0, 0, 480, 480);
      const g = brush.createLinearGradient(0, 0, canvas.width, 480);
      g.addColorStop(0, ["#efddd8", "#e0e0e0", "#000", "#f00226", "#eee"][i]);
      g.addColorStop(1, ["#f9efe8", "#e1e1e1", "#fff", "#2160ef", "#eee"][i]);
      brush.fillStyle = g;
      brush.fillRect(20, 20, canvas.width - 40, 440);
      if (i === 2) {
        brush.fillStyle = "black";
        brush.fillRect(200, 20, 75, 440);
      }
      files.push(
        new File([await canvas.convertToBlob()], "test.png", {
          type: "image/png",
        }),
      );
    }
    const photos = await load(files);
    if (!photos[0].borderCrop) throw Error("missed white border");
    const q = {
      ...p,
      photos: photos.map((x) => ({ ...x, trimBorder: true })),
      grid: { ...p.grid, lines: false, cols: 12, rows: 16 },
    };
    const order = wavePlan(q, 0);
    if (!order.analysis.uniform) throw Error("uniform fallback");
    const t = performance.now();
    for (let i = 0; i < 60; i++) {
      renderFrame(i / 24, q, out);
      if (i < 54 && i > 18 && i % 3 === 0) {
        const data = ctx.getImageData(0, 0, 540, 960).data;
        for (let j = 0; j < data.length; j += 4)
          if (data[j] < 80) throw Error("black seam");
      }
    }
    console.log("stress", performance.now() - t);
    const blob = await run(
      p,
      {
        width: 540,
        height: 960,
        fps: 24,
        start: 0,
        end: 9,
        bitrate: 10000000,
        webm: false,
        audioRate: 0,
      },
      new AbortController().signal,
      () => {},
    );
    const link = document.createElement("a");
    link.download = "Analog-Editorial.mp4";
    link.href = URL.createObjectURL(blob);
    link.click();
    return { frames, result };
  });
  const file = process.env.DEMO || join(dir, "test.mp4");
  await (await download).saveAs(file);
  const raw = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      file,
      "-vf",
      "scale=90:160",
      "-pix_fmt",
      "rgb24",
      "-f",
      "rawvideo",
      "-",
    ],
    { maxBuffer: 12e6 },
  );
  assert.equal(raw.length, 216 * 90 * 160 * 3);
  const mae = expected.result.map(
    (a, j) =>
      a.reduce(
        (s, v, k) => s + Math.abs(v - raw[expected.frames[j] * a.length + k]),
        0,
      ) / a.length,
  );
  console.log("Editorial export RGB errors", mae);
  assert(mae.every((n) => n < 10));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
  rmSync(dir, { recursive: true });
}
