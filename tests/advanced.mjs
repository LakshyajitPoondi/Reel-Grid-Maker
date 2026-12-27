import assert from "node:assert/strict";
import { wav } from "./sound.mjs";
export async function advanced(page, url) {
  const btn = (name) => page.getByRole("button", { name, exact: true }),
    click = async (name) => btn(name).click();
  const open = () => page.getByText("Open advanced editor").click();
  await open();
  await page.locator(".tabs").waitFor();
  for (const width of [1360, 390, 320, 1024]) {
    await page.setViewportSize({ width, height: 840 });
    if (process.env.CHECK_UI)
      await page.screenshot({ path: "node_modules/ui" + width + ".png" });
    assert.ok(
      await page.evaluate(
        () => innerWidth >= document.documentElement.scrollWidth,
      ),
    );
  }

  const label = (name) => page.getByLabel(name, { exact: true });
  const state = () =>
    page.evaluate(async (url) => {
      const { useProject, playhead } = await import(url);
      const { grid, pattern, custom, overrides, audio, photos } =
        useProject.getState();
      return {
        grid,
        pattern,
        custom,
        overrides,
        playhead,
        id: audio?.id,
        edits: audio?.edits,
        rotation: photos[1].rotation,
      };
    }, url);
  await label("Rows").fill("16");
  await label("Columns").fill("12");
  assert.equal((await state()).grid.cols, 12);
  await click("Animation");
  await click("Use classic patterns");
  await page.getByText("Custom reveal sequence").click();
  await label("Group simultaneous tiles").check();
  await page.getByTitle("Tile 1", { exact: true }).click();
  await page.getByTitle("Tile 4", { exact: true }).click();
  await click("Assign group");
  await click("Save & preview");
  await page.getByTitle("Pause").click();
  const before = await state();
  assert.deepEqual(before.custom[0], [0, 3]);
  assert.equal(before.custom.flat().length, 192);
  await click("Quick mode");
  assert.equal(await page.locator("#motion").inputValue(), "custom");
  await open();
  await page.locator(".tabs").waitFor();
  assert.deepEqual(await state(), before);
  await page.locator(".clips>div").nth(1).click();
  await label("Pattern").selectOption("Checkerboard");
  await label("Effect").selectOption("Scale");
  assert.equal((await state()).overrides[1].animation.effect, "Scale");
  await page.getByTitle("Undo", { exact: true }).click();
  assert.equal((await state()).overrides[1].animation, undefined);
  await page.keyboard.press("Control+Shift+z");
  assert.equal((await state()).overrides[1].animation.effect, "Scale");
  await click("Photo");
  await label("Rotation").selectOption("90°");
  assert.equal((await state()).rotation, 90);
  await page.getByText("Presets", { exact: true }).click();
  await page.getByPlaceholder("New preset name").fill("Mine");
  await click("Save current settings");
  await click("Grid");
  await label("Rows").fill("2");
  await click("Apply preset");
  assert.equal((await state()).grid.rows, 16);
  await page.locator("input[accept^=audio]").setInputFiles(wav(120));
  await page.getByText(/Detected .*120 BPM/).waitFor();
  await label("Timeline").fill("1.231");
  await page.locator(".tabs").click({ position: { x: 1, y: 1 } });
  await page.keyboard.press("b");
  assert.ok((await state()).edits.some((m) => m.kind === "user"));
  await click("+10 ms");
  await page.keyboard.press("Delete");
  assert.ok(!(await state()).edits.some((m) => m.kind === "user"));

  await click("Restore detection");
  await click("Full audio");
  await label("Timeline zoom").fill("4");
  const beat = page.locator(".beats i").nth(3),
    box = await beat.boundingBox();
  await page.mouse.move(box.x + 6, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + 10, box.y + 5, { steps: 4 });
  await page.mouse.up();
  assert.ok((await state()).edits.some((m) => m.kind === "user"));
  await click("Restore detection");
  const trim = await page.locator('[data-drag="start"]').boundingBox();
  await page.mouse.move(trim.x + 10, trim.y + 10);
  await page.mouse.down();
  await page.mouse.move(trim.x + 30, trim.y + 10, { steps: 3 });
  await page.mouse.up();
  assert.ok(+(await label("Start (s)").inputValue()) > 0);
  await click("Fit reel");
  const song = await state();
  await click("Quick mode");
  await open();
  await page.locator(".tabs").waitFor();
  assert.deepEqual(await state(), song);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const panel of ["Photos", "Soundtrack", "Timeline", "Inspector"]) {
    await page.locator(".panels").getByText(panel, { exact: true }).click();
    assert.ok(
      await page.evaluate(
        () => innerWidth >= document.documentElement.scrollWidth,
      ),
    );
  }
  await click("Appearance");
  await click("Fine 35mm");
  await click("Export settings");
  await click("Done");

  await page.evaluate(async (url) => {
    const { renderFrame, useProject, effects } = await import(url);
    const p = useProject.getState();
    const canvas = new OffscreenCanvas(180, 320),
      ctx = canvas.getContext("2d", { willReadFrequently: true });
    function frame(project, t) {
      renderFrame(t, project, canvas);
      return ctx.getImageData(0, 0, 180, 320).data;
    }
    for (const effect of effects) {
      const q = {
        ...p,
        audio: undefined,
        overrides: {},
        timing: { ...p.timing, mode: "Fixed", hold: 0, duration: 2 },
        pattern: "Sequential",
        grid: { ...p.grid, radius: 6, padding: 24, gapX: 4, gapY: 4 },
        animation: { ...p.animation, effect, length: 0.4 },
      };
      const mid = frame(q, 0.81);
      frame(q, 3);
      const repeat = frame(q, 0.81);
      if (mid.some((v, i) => v !== repeat[i]))
        throw Error("unstable " + effect);
      const end = frame(q, 2);
      const ref = frame(
        { ...q, timing: { ...q.timing, hold: 3 }, photos: q.photos.slice(1) },
        2,
      );
      if (end.some((v, i) => v !== ref[i]))
        throw Error("incorrect completion " + effect);
    }
  }, url);
  console.log("Advanced browser checks passed");
}
