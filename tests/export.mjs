import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "reel-"));
const server = await createServer({
  server: { host: "127.0.0.1", port: 5189 },
});
await server.listen();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log(e));
  await page.goto(server.resolvedUrls.local[0] + "grid");
  await page.locator(".photos img").first().waitFor();
  for (const webm of [false, true]) {
    const download = page.waitForEvent("download");
    console.log(
      await page.evaluate(async (webm) => {
        const { encode } = await import("/src/export/encode.ts");
        const { useProject } = await import("/src/store.ts");
        const p = useProject.getState();
        const t = performance.now();
        const channel = new Float32Array(96000);
        for (let i = 0; i < channel.length; i++)
          if ((i + 18000) % 24000 < 500) channel[i] = Math.sin(i * 0.2);
        const blob = await encode(
          { ...p, audio: { volume: 0.8 } },
          {
            width: 1080,
            height: 1920,
            fps: 30,
            start: 0,
            end: 2,
            bitrate: 12000000,
            webm,
            audioRate: 192000,
          },
          () => {},
          { channels: [channel], rate: 48000 },
        );
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = webm ? "test.webm" : "test.mp4";
        link.click();
        return [performance.now() - t, blob.size];
      }, webm),
    );
    const file = join(dir, webm ? "test.webm" : "test.mp4");
    await (await download).saveAs(file);
    console.log(
      execFileSync(
        "ffprobe",
        [
          "-v",
          "error",
          "-show_entries",
          "stream=codec_name,width,height,duration,r_frame_rate,nb_frames,color_space:format=format_name",
          file,
        ],
        { encoding: "utf8" },
      ),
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
    const pcm = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-i",
      file,
      "-ac",
      "1",
      "-ar",
      "48000",
      "-f",
      "s16le",
      "-",
    ]);
    const audio = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    const offsets = [6000, 30000, 54000, 78000].map(
      (i) => audio.findIndex((x, j) => j > i - 1500 && Math.abs(x) > 8000) - i,
    );
    console.log("decoded samples", audio.length, "pulse offsets", offsets);
    assert(offsets.every((n) => Math.abs(n) < 960));
    assert(Math.abs(audio.length - 96000) < 1024);
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(dir, { recursive: true });
}
