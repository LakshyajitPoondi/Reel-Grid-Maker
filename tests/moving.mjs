import { wav } from "./sound.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({ server: { port: 5281, hmr: false } });
await server.listen();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  await page.goto(server.resolvedUrls.local[0] + "#year-recap");
  await page.locator(".thumb").first().waitFor();
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 270;
    const ctx = canvas.getContext("2d"),
      { Output, WebMOutputFormat, BufferTarget, CanvasSource } =
        await import("/node_modules/mediabunny/dist/bundles/mediabunny.mjs");
    const target = new BufferTarget(),
      out = new Output({ format: new WebMOutputFormat(), target }),
      src = new CanvasSource(canvas, { codec: "vp8", bitrate: 500000 });
    out.addVideoTrack(src);
    await out.start();
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = i < 20 ? "#e84836" : "#1899ea";
      ctx.fillRect(0, 0, 480, 270);
      ctx.fillStyle = "white";
      ctx.font = "bold 34px sans-serif";
      ctx.fillText("FLIGHT  /  " + i, 55, 100);
      ctx.fillRect(i * 10, 195, 60, 4);
      await src.add(i / 20, 1 / 20);
    }
    await out.finalize();
    window.clip = new File([target.buffer], "motion.webm", {
      type: "video/webm",
    });
    const data = new DataTransfer();
    for (let i = 0; i < 10; i++) data.items.add(window.clip);
    document
      .querySelector(".library")
      .dispatchEvent(
        new DragEvent("drop", { dataTransfer: data, bubbles: true }),
      );
  });
  await page.getByLabel("Import memories", { exact: true }).waitFor();
  assert.equal(
    await page.locator(".duration").count(),
    10,
    await page
      .locator("[role=alert]")
      .allTextContents()
      .then((a) => a.join()),
  );
  const seek = async (t) =>
    page.getByLabel("Timeline", { exact: true }).evaluate((bar, t) => {
      bar.value = t;
      bar.dispatchEvent(new Event("input", { bubbles: true }));
    }, t);
  await page.evaluate(async () => {
    const { useRecap } = await import("/src/recap/player.ts");
    window.store = useRecap;
    useRecap.setState({
      mode: "Gentle drift",
      driftX: 0,
      driftY: 0,
      interval: 0,
      visible: false,
      sync: "Seconds",
    });
  });
  const check = async (t, channel) => {
    await seek(t);
    await page.waitForFunction(
      async (channel) => {
        const c = document.querySelector("main canvas");
        const { visibleCards } = await import("/src/recap/render.ts");
        const box = visibleCards(
          store.getState(),
          +document.querySelector("[aria-label=Timeline]").value,
          c.width,
          c.height,
        ).at(-1);
        const pixel = c.getContext("2d").getImageData(box.x, box.y, 1, 1).data;
        return pixel[channel] > 185 && pixel[2 - channel] < 100;
      },
      channel,
      { timeout: 5000 },
    );
  };
  await check(2.1, 0);
  await check(2.85, 2);
  await check(2.1, 0);
  await page.getByTitle("Play", { exact: true }).click();
  await page.waitForTimeout(900);
  await page.getByTitle("Pause", { exact: true }).click();
  await page
    .locator("main canvas")
    .screenshot({ path: "node_modules/moving.png" });
  await page.locator(".thumb").first().click();
  await page.getByLabel("Trim start (s)", { exact: true }).first().fill("0.2");
  assert.equal(
    await page.evaluate(() => store.getState().photos[0].clip.trimStart),
    0.2,
  );
  await page.locator("input[accept^=audio]").setInputFiles(wav(120));
  await page.waitForFunction(() => store.getState().audio?.detected);
  const detected = await page.evaluate(
    () => store.getState().audio.detected.bpm,
  );
  console.log("Detected BPM", detected);
  assert.ok(Math.abs(detected - 120) < 1);
  const profile = async (count, video, full = false) => {
    await page.evaluate(
      async ({ count, video }) => {
        const { initial } = await import("/src/recap/scene.ts");
        const p = store.getState();
        store.setState({
          ...initial,
          audio: p.audio,
          sound: p.sound,
          layout: "Auto Mix",
          transition: "Camera through memory",
          ending: "Year change",
          hero: p.hero,
          photos: [],
        });
        p.photos.forEach((m) => m.bitmap.close());
        const data = new DataTransfer();
        const img = await (await fetch("/samples.png")).blob();
        for (let i = 0; i < count; i++)
          data.items.add(
            video && (video === "all" || i % 2 === 0)
              ? new File([clip], "clip" + i + ".webm", { type: clip.type })
              : new File([img], "still" + i + ".png", { type: "image/png" }),
          );
        document
          .querySelector(".library")
          .dispatchEvent(
            new DragEvent("drop", { dataTransfer: data, bubbles: true }),
          );
      },
      { count, video },
    );
    await page.waitForFunction(
      (n) => store.getState().photos.length === n,
      count,
    );
    if (
      video &&
      !(await page.evaluate(() => store.getState().hero.clip !== undefined))
    ) {
      const file = await page.evaluate(async () =>
        Array.from(new Uint8Array(await clip.arrayBuffer())),
      );
      const choose = page.waitForEvent("filechooser");
      await page.getByLabel("Replace background", { exact: true }).click();
      await (
        await choose
      ).setFiles({
        buffer: Buffer.from(file),
        name: "hero.webm",
        mimeType: "video/webm",
      });
      await page.waitForFunction(() => !!store.getState().hero.clip);
    }
    const stats = await page.evaluate(async (full) => {
      const player = await import("/src/recap/player.ts"),
        pool = player.preview;
      const sheet = document.createElement("canvas");
      sheet.width = 840;
      sheet.height = 944;
      const ctx = sheet.getContext("2d"),
        canvas = document.querySelector("main canvas");
      const times = [],
        targets = [0.6, 2.8, 5.3, 8, 9.45, 9.86, 10.31, 13.6];
      const clock = store.getState().sound.ctx;
      const start = clock.currentTime,
        decoded = pool.decoded,
        ms = pool.decodeMs;
      const offset = full ? 0 : 4;
      player.jump(offset, true);
      let slots = 0,
        bytes = 0,
        drift = 0,
        k = 0;
      const deadline = performance.now() + 20000;
      while (
        player.playhead < (full ? 14 : 6) &&
        performance.now() < deadline
      ) {
        times.push(await new Promise(requestAnimationFrame));
        drift = Math.max(
          drift,
          Math.abs(clock.currentTime - start - (player.playhead - offset)),
        );
        slots = Math.max(
          slots,
          pool.slots.filter((s) => s.reader.file || s.job).length,
        );
        bytes = Math.max(
          bytes,
          [...pool.cache.values()].reduce(
            (n, f) => n + 4 * f.bitmap.width * f.bitmap.height,
            0,
          ),
        );
        if (full && player.playhead >= targets[k]) {
          ctx.drawImage(
            canvas,
            (k % 2) * 420,
            Math.floor(k / 2) * 236,
            420,
            236,
          );
          k++;
        }
      }
      if (full) document.body.append(sheet);
      const delta = times
        .slice(1)
        .map((n, i) => n - times[i])
        .sort((a, b) => a - b);
      return {
        fps: (1000 * delta.length) / (times.at(-1) - times[0]),
        p95: delta[Math.floor(0.95 * delta.length)],
        slots,
        bytes,
        drift,
        frames: pool.decoded - decoded,
        decodeMs: (pool.decodeMs - ms) / Math.max(1, pool.decoded - decoded),
        end: player.playhead,
      };
    }, full);
    console.log(count, video, stats);
    assert.ok(stats.slots <= 4);
    if (!full) await page.getByTitle("Pause", { exact: true }).click();
    else {
      assert.equal(stats.end, 14);
      await page
        .locator("body>canvas")
        .screenshot({ path: "node_modules/sequence.png" });
    }
  };
  await profile(10, false);
  await profile(10, true);
  await profile(20, true);
  await profile(40, "all");
  await profile(40, true, true);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: "node_modules/recap-ui.png" });
  const deterministic = await page.evaluate(async () => {
    const { renderYearRecapFrame } = await import("/src/recap/render.ts");
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 270;
    const p = store.getState();
    async function frame(t) {
      await renderYearRecapFrame(p, t, c, "export");
      return c.toDataURL();
    }
    const a = await frame(10.34),
      b = await frame(9.48);
    return a !== b && (await frame(10.34)) === a;
  });
  assert.ok(deterministic);
  const endpoints = await page.evaluate(async () => {
    const { renderYearRecapFrame } = await import("/src/recap/render.ts");
    const p = { ...store.getState(), ending: "Seamless loop" };
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 180;
    await renderYearRecapFrame(p, 0, c, "export");
    const opening = c.toDataURL();
    await renderYearRecapFrame(p, 14, c, "export");
    return opening === c.toDataURL();
  });
  assert.ok(endpoints);
  await page.getByRole("link", { name: "All templates" }).click();
  await page.locator(".tile").last().click();
  await page.waitForFunction(
    () => document.querySelectorAll(".thumb").length === 6,
  );
  assert.ok(
    await page.evaluate(
      async () => !(await import("/src/recap/player.ts")).preview,
    ),
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
