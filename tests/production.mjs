import { preview } from "vite";
import { chromium } from "playwright-core";
import { wav } from "./sound.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "studio-"));
const server = await preview({ preview: { host: "127.0.0.1", port: 5192 } });
const origin = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage();
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => {
    requests.push(r.url());
    if (
      r.method() !== "GET" ||
      ![origin, "blob:", "data:"].some((x) => r.url().startsWith(x))
    )
      errors.push(r.url());
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(msg.text());
  });
  page.setDefaultTimeout(90000);
  await page.goto(origin + "grid");
  await page.locator(".photos img").first().waitFor();
  assert(!requests.some((x) => /Export-|Advanced-|\/worker-/.test(x)));
  const dialog = page.locator("dialog.export");
  const button = (name, inDialog = true) =>
    (inDialog ? dialog : page).getByRole("button", { name, exact: true });
  async function save(name, expected) {
    const t = Date.now();
    const download = page.waitForEvent("download");
    await button(name).click();
    await Promise.race([
      dialog.getByText("Download again").waitFor(),
      dialog
        .getByRole("status")
        .filter({ hasText: /Try|failed|missing|unavailable/i })
        .waitFor()
        .then(async () => {
          throw Error(await dialog.innerText());
        }),
    ]);
    const item = await download,
      file = join(dir, item.suggestedFilename());
    await item.saveAs(file);
    const elapsed = Date.now() - t;
    const info = JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_streams",
        "-of",
        "json",
        file,
      ]),
    );
    const v = info.streams[0];
    console.log(
      item.suggestedFilename(),
      elapsed,
      "ms",
      v.width,
      v.height,
      v.r_frame_rate,
      v.duration,
      info.streams.map((x) => x.codec_name),
    );
    assert.deepEqual(
      info.streams.map((x) => x.codec_name),
      expected,
    );
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-xerror",
      "-i",
      file,
      "-f",
      "null",
      "-",
    ]);
    return file;
  }
  await button("Export MP4", false).click();
  await button("Export MP4").click();
  await button("Cancel export").click();
  await dialog.getByText("Export cancelled.").waitFor();
  for (let i = 0; i < 50 && page.workers().length; i++)
    await page.waitForTimeout(50);
  assert.equal(
    (await page.workers()).filter((w) => w.url().includes("/worker-")).length,
    0,
  );
  await save("Export MP4", ["h264"]);
  const again = page.waitForEvent("download");
  await button("Download again").click();
  await again;
  await button("Done").click();
  await page.locator("input[accept^=audio]").setInputFiles(wav(120));
  await page.getByText("pulse-120.wav").first().waitFor();
  await button("4 beats",false).click();
  await page.getByText("Open advanced editor").click();
  await button("Export settings", false).click();
  await dialog.getByLabel("Range").selectOption("1");
  await dialog.getByLabel("Start (s)").fill("0.25");
  await dialog.getByLabel("End (s)").fill("10.25");
  await dialog.getByLabel("Resolution").selectOption("720");
  await dialog.getByLabel("Filename").fill("trim");
  const file = await save("Export MP4", ["h264", "aac"]);
  const pcm = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-ac", "1", "-ar", "48000", "-f", "s16le", "-"],
    { maxBuffer: 2e6 },
  );
  const data = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
  const offsets = [0.25, 5.25, 9.75].map(
    (t) =>
      data.findIndex((x, j) => j > (t - 0.2) * 48000 && Math.abs(x) > 4500) /
        48 -
      t * 1000,
  );
  console.log("Pulse offsets ms", offsets, "samples", data.length);
  assert(offsets.every((x) => Math.abs(x) < 25));
  await button("Done").click();
  await page.setViewportSize({ width: 320, height: 680 });
  await button("Export settings", false).click();
  await dialog.getByLabel("Range").selectOption("1");
  await dialog.getByLabel("End (s)").fill("0.5");
  await dialog.getByLabel("Resolution").selectOption("0");
  await dialog.getByLabel("Width").fill("541");
  await dialog.getByText(/even dimensions/).waitFor();
  assert(await button("Export MP4").isDisabled());
  await dialog.getByLabel("Width").fill("540");
  await dialog.getByLabel("Height").fill("960");
  await dialog.getByLabel("Format").selectOption("WebM");
  await dialog.getByLabel("Include audio").uncheck();
  await dialog.getByLabel("Frame rate").selectOption("60");
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await save("Export WebM", ["vp8"]);
  await button("Done").click();
  await page.evaluate(() =>
    Object.defineProperty(window, "AudioEncoder", { value: undefined }),
  );
  await button("Export settings", false).click();
  await dialog.getByText(/Audio encoder unavailable/).waitFor();
  assert(await button("Export MP4").isDisabled());
  await dialog.getByLabel("Include audio").uncheck();
  await dialog.getByText(/Estimated/).waitFor();
  assert(await button("Export MP4").isEnabled());
  await button("Done").click();
  await page.evaluate(() =>
    Object.defineProperty(window, "VideoEncoder", { value: undefined }),
  );
  await button("Export settings", false).click();
  await dialog.getByText(/Export needs WebCodecs/).waitFor();
  assert(await button("Export MP4").isDisabled());
  const worker = requests.find((url) => url.includes("/assets/worker-"));
  assert(worker);
  assert.match((await fetch(worker)).headers.get("content-type"), /javascript/);
  assert.deepEqual(errors, []);
  console.log("Local requests only", requests.length);
} finally {
  await browser.close();
  server.httpServer.close();
  rmSync(dir, { recursive: true });
}
