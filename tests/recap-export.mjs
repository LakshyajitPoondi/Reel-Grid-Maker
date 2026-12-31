import { chromium } from "playwright-core";
import { createServer } from "vite";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { wav } from "./sound.mjs";
const ff = (...args) =>
  execFileSync("ffmpeg", ["-loglevel", "error", ...args], { maxBuffer: 32e6 });
const server = await createServer({ server: { port: 5278, hmr: false } });
await server.listen();
const b = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await b.newPage(),
    url = server.resolvedUrls.local[0],
    requests = [];
  page.on("request", (r) => {
    if (
      r.method() !== "GET" ||
      (/^http/.test(r.url()) && !r.url().startsWith(url))
    )
      requests.push(r.url());
  });
  page.on("pageerror", console.error);
  await page.goto(url + "year-recap");
  console.log("Browser", b.version());
  await page.locator(".thumb").first().waitFor();
  const clip = "node_modules/test-video.mp4";
  ff(
    "-y",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=480x270:rate=20:duration=2",
    "-vf",
    "select=if(lt(t\\,1)\\,1\\,not(mod(n\\,2)))",
    "-fps_mode",
    "vfr",
    "-c:v",
    "libx264",
    "-g",
    "20",
    clip,
  );
  await page.evaluate(
    async ({ data, count }) => {
      const { poster } = await import("/src/recap/media.ts"),
        { useRecap } = await import("/src/recap/player.ts");
      window.store = useRecap;
      const file = new File(
        [Uint8Array.from(atob(data), (c) => c.charCodeAt(0))],
        "moving.mp4",
        { type: "video/mp4" },
      );
      const p = store.getState();
      const photos = Array.from({ length: count }, (_, i) => ({
        ...p.photos[i % p.photos.length],
        id: 10000 + i,
      }));
      for (let i = 0; i < count; i += 2) {
        photos[i] = await poster(
          new File([file], "memory" + i + ".mp4", { type: file.type }),
        );
        photos[i].clip.trimStart = 0.1;
        photos[i].clip.playbackRate = 1.3;
      }
      store.setState({
        photos,
        hero: await poster(file),
        layout: "Auto Mix",
        transition: "Camera through memory",
        sync: "Manual",
        build: 0.2,
        flight: 1,
        drop: 3.5,
        end: 5.5,
        duration: 6,
        spawnRate: 8,
        batch: Math.ceil(count / 24),
        speed: 1.3,
        grain: { ...p.grain, intensity: 0.08 },
      });
    },
    {
      data: readFileSync(clip).toString("base64"),
      count: Number(process.env.MEMORIES || 10),
    },
  );
  for (const audio of process.argv.includes("--audio") ? [true] : [false]) {
    if (audio) {
      await page
        .locator("input[accept^=audio]")
        .first()
        .setInputFiles(wav(120));
      await page.waitForFunction(() => store.getState().audio?.detected);
    }
    const path =
      "node_modules/recap-" +
      (process.env.MEMORIES ?? "") +
      (audio ? "sound" : "silent") +
      ".mp4";
    const download = page.waitForEvent("download", { timeout: 180000 });
    download.catch(() => {});
    const result = await page.evaluate(async (audio) => {
      const { exportRecap } = await import("/src/recap/export.ts");
      const p = store.getState();
      const settings = {
        width: 1920,
        height: 1080,
        fps: 30,
        webm: false,
        bitrate: 12e6,
        start: 0,
        end: 6,
        audioRate: audio ? 192000 : 0,
      };
      const controller = new AbortController();
      await exportRecap(p, settings, controller.signal, (s, n) => {
        if (n > 0) controller.abort();
      }).then(
        () => {
          throw Error("Cancellation failed");
        },
        (e) => {
          if (e.name !== "AbortError") throw e;
        },
      );
      const stages = new Set(),
        t = performance.now();
      const blob = await exportRecap(
        p,
        settings,
        new AbortController().signal,
        (s, n) => stages.add(s),
      );
      const ms = performance.now() - t;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "recap.mp4";
      a.click();
      return { ms, stages: [...stages] };
    }, audio);
    console.log(result);

    await (await download).saveAs(path);
    const streams = JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_entries",
        "stream=codec_name,width,height,r_frame_rate,nb_frames,duration",
        "-of",
        "json",
        path,
      ]),
    ).streams;
    console.log(streams);
    assert.equal(streams.length, audio ? 2 : 1);
    assert.equal(streams[0].codec_name, "h264");
    assert.equal(streams[0].nb_frames, "180");
    assert.equal(streams[0].width, 1920);
    assert.equal(streams[0].height, 1080);
    assert.equal(streams[0].r_frame_rate, "30/1");
    ff("-i", path, "-f", "null", "-");
    if (audio) {
      assert.equal(streams[1].codec_name, "aac");
      const pcm = ff(
        "-i",
        path,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-f",
        "s16le",
        "-",
      );
      for (const t of [0, 3, 5.5]) {
        let peak = -1,
          at = 0;
        for (let i = Math.max(0, t * 16000 - 1200); i < t * 16000 + 1200; i++) {
          const v = Math.abs(pcm.readInt16LE(i * 2));
          if (v > peak) {
            peak = v;
            at = i / 16;
          }
        }
        console.log("pulse ms", at);
        assert.ok(peak > 5000 && Math.abs(at - t * 1000) < 40);
      }
    }
    for (const t of [1, 2, 4, 5]) {
      const raw = ff(
        "-ss",
        String(t),
        "-i",
        path,
        "-frames:v",
        "1",
        "-vf",
        "scale=320:180",
        "-pix_fmt",
        "rgb24",
        "-f",
        "rawvideo",
        "-",
      );
      const ref = await page.evaluate(async (t) => {
        const { renderYearRecapFrame } = await import("/src/recap/render.ts");
        const c = new OffscreenCanvas(1920, 1080);
        await renderYearRecapFrame(store.getState(), t, c, "export");
        const ctx = new OffscreenCanvas(320, 180).getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(c, 0, 0, 320, 180);
        return Array.from(
          ctx.getImageData(0, 0, 320, 180).data.filter((_, i) => i % 4 !== 3),
        );
      }, t);
      const error =
        raw.reduce((sum, v, i) => sum + Math.abs(v - ref[i]), 0) / raw.length;
      console.log(t, "RGB MAE", error);
      assert.ok(error < 9);
    }
  }
  assert.deepEqual(requests, []);
} finally {
  await b.close();
  await server.close();
}
