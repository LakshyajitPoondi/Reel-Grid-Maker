import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({ server: { port: 5262, hmr: false } });
await server.listen();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0] + "#year-recap");
  await page.locator(".thumb").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  const seek = async (t) =>
    page.getByLabel("Timeline", { exact: true }).evaluate((bar, t) => {
      bar.value = String(t);
      bar.dispatchEvent(new Event("input", { bubbles: true }));
    }, t);
  const pixels = () =>
    page.locator("main canvas").evaluate((c) => c.toDataURL());
  await seek(6);
  const first = await pixels();
  await seek(10);
  assert.ok((await pixels()) !== first);
  await seek(6);
  assert.ok((await pixels()) === first);
  await page.getByText("Advanced editor", { exact: true }).click();
  await page
    .getByLabel("Direction", { exact: true })
    .selectOption("Reverse flight");
  await seek(9);
  const reverse = await pixels();
  await seek(4);
  assert.ok((await pixels()) !== reverse);
  await seek(9);

  assert.ok((await pixels()) === reverse);

  await page.getByTitle("Play", { exact: true }).click();
  await page.waitForTimeout(650);
  await page.getByTitle("Pause", { exact: true }).click();
  assert.ok(
    +(await page.getByLabel("Timeline", { exact: true }).inputValue()) > 9.3,
  );
  await page.getByTitle("Restart", { exact: true }).click();
  await page
    .getByLabel("Direction", { exact: true })
    .selectOption("Forward flight");
  await page.getByText("Quick mode", { exact: true }).click();
  // Make real full-size JPEG files from differently framed bundled sample photos.
  await page.evaluate(async () => {
    const image = new Image();
    image.src = "/samples.png";
    await image.decode();
    const data = new DataTransfer();
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d");
    const w = image.width / 3,
      h = image.height / 2;
    for (let i = 0; i < 40; i++) {
      c.width = i % 3 ? 3840 : 2160;
      c.height = i % 3 ? 2160 : 3840;
      const scale =
        Math.min((w - 20) / c.width, (h - 20) / c.height) * (1 - i / 200);
      ctx.drawImage(
        image,
        w * (i % 3) + 10,
        Math.floor((i % 6) / 3) * h + 10,
        c.width * scale,
        c.height * scale,
        0,
        0,
        c.width,
        c.height,
      );
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
      data.items.add(
        new File([blob], "photo" + i + ".jpg", { type: blob.type }),
      );
    }
    document
      .querySelector(".library")
      .dispatchEvent(
        new DragEvent("drop", { dataTransfer: data, bubbles: true }),
      );
  });
  await page.waitForFunction(
    () => document.querySelectorAll(".thumb").length === 40,
    null,
    { timeout: 90000 },
  );
  await seek(7);
  const imported = await pixels();
  await seek(11);
  await seek(7);
  assert.ok((await pixels()) === imported);
  await seek(3.5);
  await page.getByTitle("Play", { exact: true }).click();
  const result = await page.evaluate(async () => {
    const canvas = document.querySelector("main canvas");
    const sheet = document.createElement("canvas");
    sheet.width = 960;
    sheet.height = 1080;
    const ctx = sheet.getContext("2d");
    const start = performance.now(),
      times = [];
    let next = 0;
    while (performance.now() - start < 8500) {
      const time = await new Promise(requestAnimationFrame);
      times.push(time);
      if (next < 8 && time - start > next * 1100) {
        ctx.drawImage(
          canvas,
          (next % 2) * 480,
          Math.floor(next / 2) * 270,
          480,
          270,
        );
        next++;
      }
    }
    const intervals = times
      .slice(1)
      .map((v, i) => v - times[i])
      .sort((a, b) => a - b);
    document.body.append(sheet);
    return {
      fps: (1000 * intervals.length) / (times.at(-1) - times[0]),
      p95: intervals[Math.floor(intervals.length * 0.95)],
    };
  });
  console.log("40 photos", result);
  await page.getByTitle("Pause", { exact: true }).click();
  if (process.env.SCREENSHOT)
    await page
      .locator("body>canvas")
      .screenshot({ path: "node_modules/flight.png" });
  await page.locator("body>canvas").evaluate((c) => c.remove());
  await seek(6);
  await page.getByRole("tab", { name: "Edit" }).click();
  for (const ratio of ["4:3", "4:5", "3:4", "1:1", "3:2", "2:3", "9:16"]) {
    await page.getByLabel("Aspect ratio", { exact: true }).selectOption(ratio);
    const [w, h] = ratio.split(":").map(Number);
    assert.equal(
      await page.locator("main canvas").evaluate((c) => c.width / c.height),
      w / h,
    );
  }
  if (process.env.SCREENSHOT)
    await page
      .locator("main canvas")
      .screenshot({ path: "node_modules/portrait.png" });
  await page.getByRole("tab", { name: "Import" }).click();
  const file = {
    name: "replacement.png",
    mimeType: "image/png",
    buffer: Buffer.from(first.split(",")[1], "base64"),
  };
  for (const button of [
    page.getByLabel("Replace background", { exact: true }),
    page.getByTitle("Replace photo", { exact: true }).first(),
  ]) {
    const chooser = page.waitForEvent("filechooser");
    await button.click();
    await (await chooser).setFiles(file);
    await page.getByLabel("Import memories", { exact: true }).waitFor();
  }
  await page
    .locator(".thumb img")
    .first()
    .evaluate((img) => {
      if (img.alt !== "replacement.png") throw Error("Replacement failed");
    });
  await page.getByTitle("Move later", { exact: true }).first().click();
  assert.equal(
    await page.locator(".thumb img").nth(1).getAttribute("alt"),
    "replacement.png",
  );
  await page.getByTitle("Remove photo", { exact: true }).first().click();
  assert.equal(await page.locator(".thumb").count(), 39);
  await page.getByRole("link", { name: "All templates" }).click();
  await page.locator(".tile").last().click();
  await page.waitForFunction(
    () => document.querySelectorAll(".thumb").length === 6,
  );
  await page.getByRole("link", { name: "All templates" }).click();
  await page.locator(".tile").first().click();
  await page.waitForFunction(
    () => document.querySelectorAll(".thumb").length === 39,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
