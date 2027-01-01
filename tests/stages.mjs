// The Import, Edit and Export tabs of the quick recap editor.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({ server: { port: 5265, hmr: false } });
await server.listen();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0] + "year-recap");
  await page.locator(".thumb").first().waitFor();
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const selected = () => page.locator('[role=tab][aria-selected="true"]');
  const button = (name) => page.getByRole("button", { name, exact: true });
  // Arranging and the soundtrack are there from the start, samples included.
  for (const name of [
    "Auto arrange",
    "Shuffle",
    "Remove all",
    "Import soundtrack",
  ])
    assert.ok(await button(name).isVisible(), name);
  await page.evaluate(async () => {
    const data = new DataTransfer();
    for (let i = 0; i < 6; i++) {
      const c = new OffscreenCanvas(i % 2 ? 640 : 360, i % 2 ? 360 : 640);
      const ctx = c.getContext("2d");
      ctx.fillStyle = `hsl(${i * 60} 70% 50%)`;
      ctx.fillRect(0, 0, c.width, c.height);
      data.items.add(
        new File([await c.convertToBlob()], i + ".png", { type: "image/png" }),
      );
    }
    document
      .querySelector(".library")
      .dispatchEvent(
        new DragEvent("drop", { dataTransfer: data, bubbles: true }),
      );
  });
  await page.waitForFunction(
    () => document.querySelectorAll(".thumb").length === 6,
  );
  for (const width of [320, 390, 768, 1024, 1360]) {
    await page.setViewportSize({ width, height: 900 });
    const tools = await page
      .locator(".tools > button")
      .evaluateAll((all) =>
        all.map((b) => [
          b.getBoundingClientRect().top,
          b.scrollWidth - b.clientWidth,
        ]),
      );
    assert.equal(tools.length, 4);
    assert.ok(
      tools.every(([top, over]) => top === tools[0][0] && over <= 0),
      width + JSON.stringify(tools),
    );
    for (const name of ["Edit", "Export", "Import"]) {
      await tab(name).click();
      assert.equal(await selected().innerText(), name);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " overflows at " + width,
      );
    }
  }
  // Slide the thumb across, then part of the way back.
  const slide = async (from, to) => {
    const a = await tab(from).boundingBox(),
      b = await tab(to).boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    assert.equal(await selected().innerText(), from);
    await page.mouse.up();
    assert.equal(await selected().innerText(), to);
  };
  await slide("Import", "Export");
  await slide("Export", "Edit");
  await tab("Edit").press("ArrowLeft");
  assert.equal(await selected().innerText(), "Import");
  await button("Continue to edit").click();
  const frame = () =>
    page.evaluate(async () => {
      const { useRecap } = await import("/src/recap/player.ts"),
        { arrange } = await import("/src/recap/scene.ts");
      return arrange(useRecap.getState())[0].width;
    });
  const before = await frame();
  await page.getByLabel("Photo frame size (%)", { exact: true }).fill("150");
  assert.ok(Math.abs((await frame()) / before - 1.5) < 1e-6);
  await page.getByLabel("Duration (s)", { exact: true }).fill("5");
  await button("Continue to export").click();
  // Every setting is on the page, with no dialog.
  assert.equal(await page.locator("dialog").count(), 0);
  await page.getByLabel("Filename", { exact: true }).fill("mine");
  await page
    .getByRole("combobox", { name: "Format", exact: true })
    .selectOption("WebM");
  await page
    .getByRole("combobox", { name: "Resolution", exact: true })
    .selectOption("720");
  const download = page.waitForEvent("download", { timeout: 60000 });
  await button("Export WebM").click();
  // The render carries on while another tab is open.
  await tab("Edit").click();
  assert.ok(await button("Advanced editor").isDisabled());
  assert.equal((await download).suggestedFilename(), "mine.webm");
  await tab("Export").click();
  await button("Download again").waitFor();
  await button("Change settings").click();
  await button("Export WebM").waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
