// Imports photos of many shapes and checks where each one plays.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({ server: { port: 5264, hmr: false } });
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
  await page.goto(server.resolvedUrls.local[0] + "year-recap");
  await page.locator(".thumb").first().waitFor();
  const shot = (name) =>
    process.env.SCREENSHOT &&
    page.screenshot({ path: "node_modules/shapes-" + name + ".png" });
  await shot("demo");
  // Vertical files are red and horizontal ones are blue.
  const add = (sizes) =>
    page.evaluate(async (sizes) => {
      const data = new DataTransfer();
      for (const [w, h] of sizes) {
        const c = new OffscreenCanvas(w, h),
          ctx = c.getContext("2d");
        ctx.fillStyle = w > h ? "#1060e0" : "#e02020";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "white";
        ctx.font = Math.min(w, h) / 6 + "px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(w + "×" + h, w / 2, h / 3);
        data.items.add(
          new File([await c.convertToBlob()], w + "x" + h + ".png", {
            type: "image/png",
          }),
        );
      }
      document
        .querySelector(".library")
        .dispatchEvent(
          new DragEvent("drop", { dataTransfer: data, bubbles: true }),
        );
    }, sizes);
  const count = (n) =>
    page.waitForFunction(
      (n) => document.querySelectorAll(".thumb").length === n,
      n,
    );
  const colours = async (t) => {
    await page.getByLabel("Timeline", { exact: true }).evaluate((bar, t) => {
      bar.value = String(t);
      bar.dispatchEvent(new Event("input", { bubbles: true }));
    }, t);
    await page.waitForTimeout(150);
    return page.locator("main canvas").evaluate((c) => {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let red = 0,
        blue = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] > 90 && d[i + 1] < 60 && d[i + 2] < 60) red++;
        if (d[i + 2] > 90 && d[i] < 40) blue++;
      }
      return { red, blue };
    });
  };
  const mix = page.getByRole("button", { name: "Auto arrange" });
  const tall = [
    [1080, 1920],
    [1080, 1350],
    [900, 1200],
    [1000, 1000],
    [800, 1200],
    [600, 2400],
  ];
  await add(tall);
  await count(6);
  await page.getByText(/Add at least 1 horizontal photo/).waitFor();
  assert.ok((await colours(11)).red > 0);
  await shot("vertical");
  await page.getByTitle("Remove background").click();
  await add([
    [1920, 1080],
    [1600, 1200],
    [1500, 1000],
    [2520, 1080],
    [3000, 600],
    [1350, 1080],
  ]);
  await count(12);
  await page
    .getByText(/You have 6 horizontal and 6 vertical or square/)
    .waitFor();
  assert.equal(await page.getByText(/Add at least 1 horizontal/).count(), 0);
  assert.equal(await page.getByText("Flight only", { exact: true }).count(), 6);
  await mix.click();
  const names = await page
    .locator(".thumb img")
    .evaluateAll((all) => all.map((i) => i.alt));
  for (let i = 0; i < 12; i += 2) {
    const wide = names.slice(i, i + 2).filter((n) => {
      const [w, h] = n.split(".")[0].split("x").map(Number);
      return w > h;
    });
    assert.equal(wide.length, 1, names.join());
  }
  const flight = await colours(5);
  assert.ok(flight.red > 1000 && flight.blue > 1000, JSON.stringify(flight));
  await shot("mixed");
  for (let t = 10.1; t < 12.9; t += 0.2) {
    const c = await colours(t);
    assert.ok(c.blue > 1000 && c.red === 0, t + JSON.stringify(c));
  }
  await shot("slideshow");
  await page.getByRole("tab", { name: "Edit" }).click();
  await page.getByLabel("Horizontal photos only", { exact: true }).uncheck();
  let red = 0;
  for (let t = 10.1; t < 12.9; t += 0.2) red += (await colours(t)).red;
  assert.ok(red > 0);
  await page.getByRole("tab", { name: "Import" }).click();
  assert.equal(await page.getByText("Flight only", { exact: true }).count(), 0);
  await page.getByRole("tab", { name: "Edit" }).click();
  await page.getByLabel("Horizontal photos only", { exact: true }).check();
  await page.getByRole("tab", { name: "Import" }).click();
  for (const width of [320, 390, 768, 1360]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (width === 390) {
      await page.locator(".library").scrollIntoViewIfNeeded();
      await shot("phone");
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
