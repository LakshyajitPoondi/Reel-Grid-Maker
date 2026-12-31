import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";
import { wav } from "./sound.mjs";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5233, hmr: false },
});
await server.listen();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 960 },
    hasTouch: true,
    deviceScaleFactor: 0.75,
  });
  page.setDefaultTimeout(6000);
  await page.goto(server.resolvedUrls.local[0] + "grid", { timeout: 30000 });
  await page.locator(".thumb").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const snap = async (name) => {
    if (process.env.SCREENSHOT)
      await page.screenshot({
        path: "node_modules/" + name + ".png",
        fullPage: true,
      });
  };
  await snap("desk");
  const canvas = page.locator("main canvas"),
    initial = await canvas.elementHandle();
  const toggle = page.getByLabel("Insta UI", { exact: true });
  const tip = page.getByRole("tooltip");
  assert.equal(await button("Expanded").count(), 0);
  await button("Standard").hover();
  await tip.waitFor();
  await page.keyboard.press("Escape");
  await button("Phone").focus();
  await tip.waitFor();
  await page.keyboard.press("Escape");
  for (const width of [1360, 390, 320, 830]) {
    await page.setViewportSize({ width, height: 850 });
    for (const view of ["Standard", "Phone"]) {
      await button(view).click();
      for (const ratio of [
        "9:16",
        "16:9",
        "4:3",
        "4:5",
        "3:2",
        "2:3",
        "1:1",
        "3:4",
      ]) {
        await button(ratio).click();
        const [w, h] = ratio.split(":").map(Number);
        const box = await canvas.boundingBox(),
          frame = await page.locator(".screen").boundingBox();
        assert.ok(
          box.width > 0 && Math.abs(box.width / box.height - w / h) < 0.01,
          JSON.stringify({ view, width, ratio, box }),
        );
        assert.ok(
          box.width <= frame.width + 1 && box.height <= frame.height + 1,
        );
        if (view === "Phone")
          assert.ok(Math.abs(frame.width / frame.height - 9 / 19.5) < 0.01);
        if (view === "Standard")
          assert.ok(
            Math.abs(frame.width - box.width) < 1 &&
              Math.abs(frame.height - box.height) < 1,
          );
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          width + " overflow",
        );
      }
    }
    await button("Standard").click();
    await button("9:16").click();
    const frame = () => canvas.evaluate((c) => c.toDataURL());
    await page.waitForFunction(
      () =>
        document.querySelector("main canvas").height >
        document.querySelector("main canvas").width,
    );
    const before = await frame();
    await toggle.check();
    await page.locator(".social").waitFor();
    assert.equal(await page.locator(".caption b").innerText(), "lxy_visuals");
    assert.equal((await frame()) === before, true);
    await page.evaluate(() => scrollTo(0, 0));
    if (width === 390) {
      await snap("mobile");
      await page.locator(".viewerBar .hint").tap();
      await tip.waitFor();
    }
    await toggle.uncheck();
    assert.equal(await button("Phone").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".social").count(), 0);
  }
  await page.locator("input[accept^=audio]").setInputFiles(wav(120));
  await page.getByText(/Detected .*120 BPM/).waitFor();
  await page.getByTitle("Restart").click();
  await page.getByTitle("Play", { exact: true }).click();
  let t = 0;
  for (const view of ["Standard", "Phone"]) {
    await button(view).click();
    await page.waitForTimeout(120);
    const next = Number(await page.getByLabel("Timeline").inputValue());
    assert.ok(next > t);
    t = next;
    assert.ok(
      await initial.evaluate(
        (c) => c === document.querySelector("main canvas"),
      ),
    );
  }
  await page.getByTitle("Pause", { exact: true }).click();
  await button("Fullscreen").click();
  await button("Exit fullscreen").click();
  console.log("Viewer matrix, overlay, tooltips and playback passed");
} finally {
  await browser.close();
  await server.close();
}
