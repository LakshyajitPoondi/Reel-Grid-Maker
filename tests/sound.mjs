import assert from "node:assert/strict";
export function wav(bpm) {
  const rate = 16000,
    n = rate * 72,
    buffer = Buffer.alloc(44 + n * 2);
  buffer.write("RIFF");
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(n * 2, 40);
  if (bpm)
    for (let i = 0; i < n; i++) {
      const j = i % Math.round((rate * 60) / bpm);
      buffer.writeInt16LE(
        Math.round(Math.sin(j * 0.04) * Math.exp(-j / 400) * 25000),
        44 + 2 * i,
      );
    }
  return { buffer, name: "pulse-" + bpm + ".wav", mimeType: "audio/wav" };
}
export async function checkAudio(page, url) {
  const audio = page.locator("input[accept^=audio]");
  const bar = page.getByLabel("Timeline");
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const press = (name) => page.getByTitle(name, { exact: true }).click();
  await audio.setInputFiles(wav(120));
  await page.getByText(/Detected .*120 BPM/).waitFor({ timeout: 5000 });
  await btn("Half").click();
  assert.equal(await page.getByLabel("Manual BPM").inputValue(), "60");
  await btn("Double").click();
  await page.getByLabel("Manual BPM").fill("107");
  await btn("Detect again").click();
  await page.getByText(/Detected .*120 BPM/).waitFor();
  assert.equal(await page.getByLabel("Manual BPM").inputValue(), "107");
  for (const width of [320, 390, 1360]) {
    await page.setViewportSize({ width, height: 840 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.CHECK_WAVE)
      await page
        .locator(".sound")
        .screenshot({ path: "node_modules/sound" + width + ".png" });
  }
  assert.ok(
    await page.locator(".wave canvas").evaluate((el) => {
      const ctx = el.getContext("2d");
      const pixels = ctx.getImageData(0, 0, el.width, el.height).data;
      return (
        pixels.some((v, i) => i % 4 === 0 && v === 255) &&
        pixels.some((v, i) => i % 4 === 0 && v === 202)
      );
    }),
  );
  await btn("Free").click();
  await btn("Manual").click();
  await page.getByLabel("Start (s)").fill("1.25");
  await page.getByLabel("Beat offset").fill("-50");
  await btn("Tiles per beat").click();
  await btn("¼").click();
  await page.getByText(/continues silently/).waitFor();
  await btn("Beats per photo").click();
  await btn("Auto").click();
  await press("Restart");
  await press("Play");
  await page.waitForTimeout(350);
  await press("Mute");
  const before = +(await bar.inputValue());
  await page.waitForTimeout(350);
  assert.ok(+(await bar.inputValue()) > before + 0.15);
  await press("Unmute");
  await btn("Zoom to reel").click();
  await page.locator(".wave canvas").click();
  await press("Pause");
  assert.ok(
    Math.abs(
      +(await bar.inputValue()) - Number(await bar.getAttribute("max")) / 2,
    ) < 1,
  );
  const frozen = await bar.inputValue();
  await page.waitForTimeout(100);
  assert.equal(await bar.inputValue(), frozen);
  await press("Play");
  await page.waitForTimeout(180);
  await press("Pause");
  assert.ok(+(await bar.inputValue()) > +frozen);
  await press("Loop");
  await bar.fill(String(+(await bar.getAttribute("max")) - 0.1));
  await press("Play");
  await page.waitForTimeout(300);
  await press("Pause");
  assert.ok(+(await bar.inputValue()) < 1);
  await press("Restart");
  await press("Mute");
  await page.getByText("Open advanced editor").click();
  await page.locator(".tabs").waitFor();
  console.log(
    "Audio timing",
    await page
      .evaluate(async (url) => {
        const api = await import(url);
        const { grid, photos } = api.useProject.getState();
        api.useProject.setState({ grid: { ...grid, rows: 16, cols: 12 } });
        const { ctx } = api.currentSound();
        const errors = [],
          lateness = [];
        const duration = photos.length === 20 ? 50 : 11;
        const start = ctx.currentTime;
        let next = 0.2;
        function tick() {
          const t = api.playhead;
          errors.push(Math.abs(ctx.currentTime - start - t) * 1000);
          if (t >= next) {
            lateness.push((t - next) * 1000);
            next += 0.5;
          }
        }
        api.transport.addEventListener("tick", tick);
        document.querySelector(".play").click();
        const deadline = performance.now() + duration * 2500;
        while (
          ctx.currentTime - start < duration &&
          performance.now() < deadline
        )
          await new Promise((resolve) => setTimeout(resolve, 30));
        api.transport.removeEventListener("tick", tick);
        document.querySelector(".play").click();
        api.useProject.setState({ grid });
        return {
          photos: photos.length,
          callbacksPerSecond: errors.length / duration,
          beats: lateness.length,
          meanMs: lateness.reduce((x, y) => x + y, 0) / lateness.length,
          maxMs: Math.max(...lateness),
          clockErrorMs: Math.max(...errors),
        };
      }, url)
      .then((stats) => {
        assert.ok(
          stats.beats >= (stats.photos === 20 ? 99 : 20) &&
            stats.clockErrorMs < 150,
          JSON.stringify(stats),
        );
        return stats;
      }),
  );
  await btn("Quick mode").click();
  await audio.setInputFiles(wav(0));
  await page.getByText(/No steady pulse/).waitFor();
  await audio.setInputFiles({
    name: "bad.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from("bad"),
  });
  await page.getByText(/Cannot decode/).waitFor();
  await btn("Remove audio").click();
  assert.equal(await page.locator(".wave").count(), 0);
}
