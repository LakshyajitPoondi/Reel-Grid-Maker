import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { checkAudio } from "./sound.mjs";
import { createServer } from "vite";
const server = await createServer({ server: { host: "127.0.0.1", port: 5201, strictPort: false } });
await server.listen();
const origin = server.resolvedUrls.local[0];
const harness = "tests/harness.ts";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 840 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => {
    if (r.method() !== "GET" || ![origin, "data:", "blob:"].some(x => r.url().startsWith(x))) errors.push(r.url());
  });
  page.on("response", r => { if (r.status() >= 400) errors.push(r.status() + " " + r.url()); });
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.setDefaultTimeout(30000);
  const response = await page.goto(origin + "grid");
  assert.equal(response.status(), 200);
  await page.locator(".photos img").first().waitFor();
  await page.reload();
  await page.locator(".photos img").first().waitFor({ timeout: 10000 });
  if (process.env.ADVANCED || process.argv.includes("--advanced")) {
    const { advanced } = await import("./advanced.mjs");
    await advanced(page, "/" + harness);
    assert.deepEqual(errors, []);
  } else if (process.env.AUDIO_ONLY) {
    // Match the full suite's starting duration and loop state for checkAudio.
    await page.getByLabel("Creative preset").selectOption("Classic");
    await page.getByTitle("Loop").click();
    await checkAudio(page, "/" + harness);
    assert.deepEqual(errors, []);
    console.log("Audio checks passed");
  } else {
    if (process.env.SCREENSHOT)
      await page.screenshot({ path: process.env.SCREENSHOT });
    await page.getByTitle("Restart").click();
    await page.getByTitle("Play", { exact: true }).click();
    await page.waitForTimeout(220);
    await page.getByTitle("Pause").click();
    const bar = page.getByLabel("Timeline");
    const paused = Number(await bar.inputValue());
    assert.ok(paused > 0);
    await page.waitForTimeout(100);
    assert.equal(+(await bar.inputValue()), paused);
    await page.getByTitle("Play", { exact: true }).click();
    await page.waitForTimeout(100);
    await page.getByTitle("Pause").click();
    assert.ok(+(await bar.inputValue()) > paused);
    await page.getByTitle("Restart").click();
    assert.equal(+(await bar.inputValue()), 0);
    await page.getByLabel("Creative preset").selectOption("Classic");
    await bar.fill("14.98");
    await page.getByTitle("Play", { exact: true }).click();
    await page.waitForTimeout(120);
    await page.getByTitle("Pause").click();
    assert.ok(+(await bar.inputValue()) < 2);

    for (const width of [320, 390, 768, 1024, 1360]) {
      await page.setViewportSize({ width, height: 840 });
      for (const ratio of ["16:9", "4:3", "4:5", "3:4", "9:16"]) {
        await page.getByRole("button", { name: ratio, exact: true }).click();
        const [w, h] = ratio.split(":").map(Number);
        const box = await page.locator("main canvas").boundingBox();
        assert.ok(Math.abs(box.width / box.height - w / h) < 0.01);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        if (width === 390 && ratio === "16:9" && process.env.SCREENSHOT)
          await page.screenshot({
            path: "node_modules/mobile.png",
            fullPage: true,
          });
      }
    }
    for (const name of [
      "Coarse",
      "Fine",
      "Ultra",
      "Balanced",
      "Fast",
      "Slow",
      "Normal",
      "Light",
      "Medium",
      "Heavy",
      "None",
    ])
      await page.getByRole("button", { name, exact: true }).click();
    for (let index = 0; index < 7; index++)
      await page.getByLabel("Transition pattern").selectOption({ index });
    await page.getByTitle("Loop").click();
    assert.equal(await bar.getAttribute("max"), "13.5");
    const files = await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 2560;
      canvas.height = 1920;
      const ctx = canvas.getContext("2d");
      return ["png", "jpeg", "webp"].map((type) => {
        const gradient = ctx.createLinearGradient(0, 0, 2560, 1920);
        gradient.addColorStop(0, "blue");
        gradient.addColorStop(1, type === "png" ? "yellow" : "red");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 2560, 1920);
        return canvas.toDataURL("image/" + type);
      });
    });
    const upload = async (n) =>
      page.locator("input[type=file][accept^=image]").setInputFiles(
        Array.from({ length: n }, (_, i) => {
          const [header, data] = files[i % 3].split(",");
          return {
            name: "photo" + i + "." + header.split("/")[1].split(";")[0],
            mimeType: header.slice(5, -7),
            buffer: Buffer.from(data, "base64"),
          };
        }),
      );

    const count = (n) =>
      page.waitForFunction(
        (n) => document.querySelectorAll(".photos img").length === n,
        n,
      );
    await upload(4);
    await count(4);
    await page.getByText(/Add 1 more/).waitFor();
    await page.evaluate(async (data) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([await (await fetch(data)).blob()], "drop.jpg", {
          type: "image/jpeg",
        }),
      );
      document.querySelector(".stage").dispatchEvent(
        new DragEvent("drop", {
          bubbles: true,
          cancelable: true,
          dataTransfer: transfer,
        }),
      );
    }, files[1]);
    await count(5);
    await upload(16);
    await page.getByRole("alert").waitFor();
    await upload(15);
    await count(20);
    const frameStats = await page.evaluate(async (url) => {
      const { useProject } = await import(url);
      const { grid } = useProject.getState();
      useProject.setState({ grid: { ...grid, rows: 16, cols: 12 } });
      const button = document.querySelector(".play");
      button.click();
      const times = [];
      for (let i = 0; i < 75; i++)
        times.push(await new Promise(requestAnimationFrame));
      button.click();
      useProject.setState({ grid });
      return Math.round(74000 / (times.at(-1) - times[0]));
    }, "/" + harness);
    console.log(
      "Headless animation callbacks per second, 20 photos / 192 tiles:",
      frameStats,
    );
    const cards = page.locator(".thumb");
    await checkAudio(page, "/" + harness);
    await cards.first().dragTo(cards.nth(2));
    assert.equal(
      await page.locator(".thumb img").first().getAttribute("alt"),
      "photo1.jpeg",
    );
    await page.getByTitle("Move earlier").nth(1).click();
    await page.getByTitle("Remove photo").first().click();
    await count(19);
    await page.getByTitle("Undo", { exact: true }).click();
    await count(20);
    await page.getByTitle("Replace photo").nth(1).click();
    await upload(1);
    await page.waitForFunction(() =>
      document.querySelectorAll(".thumb img")[1].alt.startsWith("photo0"),
    );
    await cards.first().click();
    await page.getByLabel("Zoom").fill("180");
    await page.getByText("Contain", { exact: true }).click();
    await page.getByText("Confirm", { exact: true }).click();
    await cards.first().click();
    assert.equal(await page.getByLabel("Zoom").inputValue(), "180");
    await page.getByText("Cancel", { exact: true }).click();
    for (const name of [
      "Auto arrange",
      "Undo",
      "Shuffle",
      "Undo",
      "Remove all",
    ])
      await page.getByRole("button", { name, exact: true }).click();
    await count(0);
    await page.evaluate(async (url) => {
      const { renderFrame, placement, useProject, formats, samples } =
        await import(url);
      const p = {
        ...useProject.getInitialState(),
        photos: await samples(),
        pattern: "Sequential",
      };
      p.grid = { ...p.grid, rows: 16, cols: 12, lines: false };
      p.timing = { ...p.timing, fade: false };
      for (const format of Object.keys(formats)) {
        const project = { ...p, format };
        const [w, h] = formats[format].map((x) => x / 2);
        const target = new OffscreenCanvas(w, h);
        const ctx = target.getContext("2d", { willReadFrequently: true });
        const reference = new OffscreenCanvas(w, h).getContext("2d");
        function frame(time) {
          renderFrame(time, project, target);
          return ctx.getImageData(0, 0, w, h).data;
        }
        function image(photo) {
          const r = placement(
            w,
            h,
            photo.bitmap.width,
            photo.bitmap.height,
            "Cover",
            photo,
          );
          reference.drawImage(photo.bitmap, r.x, r.y, r.w, r.h);
          return reference.getImageData(0, 0, w, h).data;
        }
        const first = image(p.photos[0]),
          second = image(p.photos[1]);
        const mid = frame(1.75),
          end = frame(2.5);
        frame(8);
        const repeat = frame(1.75);
        for (let i = 0; i < mid.length; i++) {
          if (
            mid[i] !== repeat[i] ||
            end[i] !== second[i] ||
            mid[i] !== (i < Math.round(h / 2) * w * 4 ? second[i] : first[i])
          )
            throw Error(
              "pixel mismatch " +
                format +
                " " +
                i +
                " " +
                [mid[i], repeat[i], end[i], second[i], first[i]],
            );
        }
      }

      const target = new OffscreenCanvas(540, 960);
      const ctx = target.getContext("2d", { willReadFrequently: true });
      function pixels(project, t) {
        renderFrame(t, project, target);
        return ctx.getImageData(0, 0, 540, 960).data;
      }
      const clean = pixels(p, 1.75);
      let previous = 0;
      for (const intensity of [0.065, 0.13, 0.22]) {
        const project = { ...p, grain: { ...p.grain, intensity } };
        const a = pixels(project, 1.75),
          b = pixels(project, 1.85),
          c = pixels(project, 1.75),
          still = pixels(project, 0),
          animated = pixels(project, 0.1),
          loop = pixels(project, 15);
        if (
          !still.some((v, i) => v !== animated[i]) ||
          still.some((v, i) => v !== loop[i])
        )
          throw Error("grain animation or loop");
        let diff = 0,
          drift = [0, 0, 0];
        for (let i = 0; i < a.length; i++) {
          if (a[i] !== c[i]) throw Error("unstable grain");
          diff += Math.abs(a[i] - clean[i]);
          if (i % 4 < 3) drift[i % 4] += a[i] - clean[i];
        }
        if (
          !a.some((v, i) => v !== b[i]) ||
          diff <= previous ||
          drift.some((v) => Math.abs(v) > 540 * 960 * 2)
        )
          throw Error("grain strength or balance");
        previous = diff;
      }
    }, "/" + harness);
    assert.deepEqual(errors, []);
    console.log("Browser checks passed");
  }
} finally {
  await browser.close();
  await server.close();
}

