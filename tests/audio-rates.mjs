// Any soundtrack exports, whatever the file's or the audio device's sample rate.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({ server: { port: 5266, hmr: false } });
await server.listen();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
const dir = mkdtempSync(join(tmpdir(), "rates-"));
const ff = (...args) =>
  execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { maxBuffer: 32e6 });
// A short tone at the start of every second.
function tone(rate, channels) {
  const file = join(dir, `${rate}-${channels}.wav`);
  const source = `aevalsrc=0.8*sin(880*PI*t)*lt(mod(t\\,1)\\,0.05):s=${rate}:d=8`;
  ff("-f", "lavfi", "-i", source, "-ac", String(channels), file);
  return file;
}
try {
  // The rates of a headset call, a studio interface and an ordinary device.
  for (const device of [16000, 96000, 44100]) {
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    await page.addInitScript((device) => {
      const Native = window.AudioContext;
      window.AudioContext = class extends Native {
        constructor(options) {
          super({ sampleRate: device, ...options });
        }
      };
    }, device);
    await page.goto(server.resolvedUrls.local[0] + "year-recap");
    await page.locator(".thumb").first().waitFor();
    const tab = (name) => page.getByRole("tab", { name }).click();
    const files =
      device === 96000
        ? [
            [8000, 1],
            [22050, 2],
            [44100, 2],
            [88200, 2],
            [192000, 2],
            [48000, 6],
          ]
        : [[44100, 2]];
    for (const [rate, channels] of files) {
      const file = tone(rate, channels);
      await tab("Import");
      await page.locator("input[accept^=audio]").first().setInputFiles(file);
      await page.getByText(`${rate}-${channels}.wav ·`).waitFor();
      await tab("Export");
      await page
        .getByRole("combobox", { name: "Format", exact: true })
        .selectOption("WebM");
      const button = page.getByRole("button", {
        name: "Export WebM",
        exact: true,
      });
      await button.and(page.locator(":enabled")).waitFor();
      const data = await page.evaluate(async () => {
        const { exportRecap } = await import("/src/recap/export.ts"),
          { useRecap } = await import("/src/recap/player.ts");
        const blob = await exportRecap(
          useRecap.getState(),
          {
            width: 320,
            height: 180,
            fps: 24,
            webm: true,
            bitrate: 1e6,
            start: 0,
            end: 3,
            audioRate: 128000,
          },
          new AbortController().signal,
          () => {},
        );
        const reader = new FileReader();
        reader.readAsDataURL(blob);
        await new Promise((done) => (reader.onload = done));
        return reader.result.split(",")[1];
      });
      const out = join(dir, "out.webm");
      execFileSync("tee", [out], {
        input: Buffer.from(data, "base64"),
        stdio: ["pipe", "ignore", "inherit"],
      });
      const raw = ff(
        ...["-i", out, "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
      );
      const pcm = Array.from({ length: raw.length / 2 }, (_, i) =>
        raw.readInt16LE(i * 2),
      );
      // The tones keep their place and pitch.
      for (const second of [1, 2]) {
        const from = second * 16000 - 3200;
        const at =
          from +
          pcm.slice(from, from + 6400).findIndex((v) => Math.abs(v) > 2500);
        assert.ok(
          Math.abs(at / 16 - second * 1000) < 25,
          `${device} ${rate}: tone at ${at / 16} ms`,
        );
        const part = pcm.slice(at + 80, at + 720);
        const crossings = part.filter((v, i) => i && v > 0 !== part[i - 1] > 0);
        const pitch = (crossings.length / 2) * 25;
        assert.ok(Math.abs(pitch - 440) < 30, `${device} ${rate}: ${pitch} Hz`);
      }
      console.log(device, "device,", rate, "file,", channels, "channels OK");
    }
    await page.close();
  }
} finally {
  rmSync(dir, { recursive: true });
  await browser.close();
  await server.close();
}
