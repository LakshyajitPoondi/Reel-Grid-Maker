import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";
import { wav } from "./sound.mjs";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5217, hmr: false },
});
await server.listen();
const b = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const p = await b.newPage({ viewport: { width: 1360, height: 840 } });
  p.setDefaultTimeout(7000);
  await p.goto(server.resolvedUrls.local[0] + "grid");
  await p.locator(".thumb").first().waitFor();
  const label = (name) => p.getByLabel(name, { exact: true });
  const button = (name) => p.getByRole("button", { name, exact: true }).click();
  const set = async (name, v) => {
    await label(name).fill(String(v));
    await label(name).blur();
  };
  const state = () =>
    p.evaluate(async () => {
      const { useProject } = await import("/src/store.ts");
      const { grid, timing, engine } = useProject.getState();
      return { grid, timing, engine };
    });
  const frame = () => p.locator("main canvas").evaluate((c) => c.toDataURL());
  const before = await frame();
  await set("Rows", 12);
  await set("Columns", 30);
  assert.equal((await state()).grid.cols, 16);
  assert.ok((await frame()) !== before);
  const summary = p.getByText("More grid settings");
  await summary.press("Enter");
  await button("Auto-fit to aspect ratio");
  assert.equal((await state()).grid.rows, 16);
  await label("Lock square tiles").check();
  await label("Link gaps").check();
  await set("Horizontal gap", 8);
  assert.equal(await label("Vertical gap").inputValue(), "8");
  await label("Link gaps").uncheck();
  await set("Vertical gap", 9);
  await set("Padding", 40);
  await label("Padding slider").press("ArrowRight");
  await label("Grid lines").uncheck();
  assert.ok(!(await label("Line thickness").isVisible()));
  await label("Grid lines").check();
  await set("Line thickness", 5);
  await set("Line opacity", 0.8);
  await label("Line colour").fill("#008877");
  const { grid } = await state();
  for (const [key, v] of Object.entries({
    gapX: 8,
    gapY: 9,
    padding: 41,
    thickness: 5,
    opacity: 0.8,
    color: "#008877",
    square: true,
  }))
    assert.equal(grid[key], v, key);
  await summary.press("Space");
  assert.ok(!(await label("Padding").isVisible()));
  await set("BPM", 96);
  await button("4 beats");
  const menu = label("Creative preset");
  await menu.focus();
  await p.keyboard.press("Alt+ArrowDown");
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  assert.equal(await menu.inputValue(), "Dramatic Contrast");
  assert.deepEqual((await state()).grid, grid);
  assert.equal((await state()).timing.beats, 4);
  await label("Animation pattern").selectOption("Dark First");
  assert.equal((await state()).engine.global.bias, 0);
  await p.getByText("Custom animation settings").click();
  await set("Steps", 6);
  await set("Transition ratio", 0.7);
  await set("Spatial coherence", 0.55);
  const { global } = (await state()).engine;
  assert.deepEqual(
    [global.steps, global.ratio, global.coherence],
    [6, 0.7, 0.55],
  );
  await button("Randomize transitions");
  assert.ok(Object.keys((await state()).engine.cuts).length);
  await button("Custom");
  await set("Seconds per photo", 1.8);
  await button("2 beats");
  await button("Open advanced editor");
  await label("Rows").waitFor();
  assert.equal(await label("Padding").inputValue(), "41");
  await set("Rows", 10);
  await button("Animation");
  assert.equal(await label("Reveal mode").inputValue(), "Dark First");
  await button("Quick mode");
  assert.equal(await label("Rows").inputValue(), "10");
  await p.setViewportSize({ width: 320, height: 790 });
  await summary.click();
  await p.locator("input[accept^=audio]").setInputFiles(wav(120));
  await p.getByText(/Detected .*120 BPM/).waitFor();
  await button("Manual");
  await set("Manual BPM", 96);
  await set("Volume (%)", 60);
  assert.equal(await label("Volume").inputValue(), "0.6");
  await set("Trim end (s)", 8);
  await menu.selectOption("Minimal");
  assert.equal((await state()).timing.bpm, 96);
  await button("Play / pause");
  await p.getByTitle("Pause", { exact: true }).waitFor();
  await button("Play / pause");
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await button("Remove audio");
  console.log("Quick controls and editor synchronization passed");
} finally {
  await b.close();
  await server.close();
}
