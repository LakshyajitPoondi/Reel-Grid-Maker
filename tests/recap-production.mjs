import { preview } from "vite";
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { wav } from "./sound.mjs";

const server = await preview({ preview: { port: 5286 } }),
  origin = server.resolvedUrls.local[0];
const b = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const p = await b.newPage({ viewport: { width: 1360, height: 900 } });
  const errors = [],
    requests = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    requests.push(r.url());
    if (
      r.method() !== "GET" ||
      !["blob:", "data:", origin].some((s) => r.url().startsWith(s))
    )
      errors.push(r.url());
  });
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  p.setDefaultTimeout(12000);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const field = (name) =>
    ["Creative preset", "Range"].includes(name)
      ? p.getByRole("combobox", { name, exact: true })
      : p.getByLabel(name, { exact: true });
  await p.goto(origin);
  assert.equal(await p.locator(".tile").count(), 2);
  await p.goto(origin + "grid");
  await p.reload();
  await p.locator(".thumb").first().waitFor();
  await p.getByRole("link", { name: "All templates" }).click();
  await p.locator(".tile").first().click();
  await p.reload();
  await p.locator(".thumb").first().waitFor();
  assert.ok(
    !requests.some((r) => r.includes("export.worker") || r.includes("Export-")),
  );
  const width = async () =>
    (await p.locator("main canvas").boundingBox()).width;
  const compact = await width();
  await click("Expanded");
  assert.ok((await width()) > compact);
  await click("Phone");
  await click("Fullscreen");
  await click("Exit fullscreen");
  await click("Compact");
  const tab = (name) => p.getByRole("tab", { name }).click();
  await tab("Edit");
  for (const name of [
    "Memory Tunnel",
    "Editor's Recap",
    "Nostalgia",
    "Memory Orbit",
  ]) {
    await field("Creative preset").selectOption(name);
    assert.equal(await field("Creative preset").inputValue(), name);
  }
  await field("Photo frame size (%)").fill("130");
  assert.equal(await field("Creative preset").inputValue(), "Custom");
  await click("Undo");
  assert.equal(await field("Creative preset").inputValue(), "Memory Orbit");
  await click("Redo");
  await p.getByRole("link", { name: "All templates" }).click();
  await p.locator(".tile").first().click();
  await tab("Edit");
  assert.equal(await field("Creative preset").inputValue(), "Custom");
  await tab("Import");
  await p.locator(".thumb").first().click();
  await field("Zoom").fill("1.5");
  await click("Done");
  await click("Adjust background");
  await field("Background zoom").fill("1.2");
  await click("Done");
  await tab("Export");
  await field("Export framing").selectOption("1");
  await tab("Import");
  // With only samples loaded, a dropped track reveals the soundtrack card.
  await p.evaluate(async (data) => {
    const bytes = await (await fetch("data:audio/wav;base64," + data)).blob();
    const dropped = new DataTransfer();
    dropped.items.add(new File([bytes], "pulse.wav", { type: "audio/wav" }));
    document
      .querySelector(".recap")
      .dispatchEvent(
        new DragEvent("drop", { dataTransfer: dropped, bubbles: true }),
      );
  }, wav(120).buffer.toString("base64"));
  await p
    .getByText(/120 BPM/)
    .first()
    .waitFor();
  await p.getByText("Synchronization", { exact: true }).click();
  await field("Audio start (s)").fill("0.25");
  await click("Undo");
  assert.equal(await field("Audio start (s)").inputValue(), "0");
  await click("Redo");
  await click("Advanced editor");
  await click("Next frame");
  const marker = p.getByTitle("Drag drop start");
  await marker.focus();
  await marker.press("ArrowRight");
  await click("Undo");
  await p.locator('[title="Cut 2"]').click();
  await p.screenshot({
    path: "node_modules/advanced-production.png",
    fullPage: true,
  });
  await click("Export video");
  const dialog = p.locator("dialog.export");
  await click("Export MP4");
  await click("Cancel export");
  await dialog.getByText("Export cancelled.").waitFor();
  await field("Range").selectOption("1");
  await dialog.getByLabel("Start (s)", { exact: true }).fill("1.25");
  await dialog.getByLabel("End (s)", { exact: true }).fill("3.25");
  const download = p.waitForEvent("download", { timeout: 60000 });
  download.catch(() => {});
  await click("Export MP4");
  await dialog
    .getByText("Download again")
    .waitFor({ timeout: 60000 })
    .catch(async () => {
      throw Error(await dialog.innerText());
    });
  const path = "node_modules/recap-vertical.mp4";
  await (await download).saveAs(path);
  const streams = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_name,width,height,nb_frames,duration",
      "-of",
      "json",
      path,
    ]),
  ).streams;
  console.log(b.version(), streams);
  assert.equal(streams[0].width, 1080);
  assert.equal(streams[0].height, 1920);
  assert.equal(streams[0].nb_frames, "60");
  assert.equal(streams[1].codec_name, "aac");
  const ff = (...args) =>
    execFileSync("ffmpeg", ["-v", "error", "-i", path, ...args, "-"]);
  const pixels = ff(
    "-frames:v",
    "1",
    "-vf",
    "scale=108:192",
    "-pix_fmt",
    "gray",
    "-f",
    "rawvideo",
  );
  assert.ok(
    pixels.subarray(0, 108 * 60).every((n) => n < 5) &&
      pixels.subarray(108 * 132).every((n) => n < 5) &&
      pixels.subarray(108 * 70, 108 * 120).some((n) => n > 40),
  );
  const pcm = ff("-vn", "-ac", "1", "-ar", "16000", "-f", "s16le");
  for (const t of [0, 0.5, 1, 1.5])
    assert.ok(
      Array.from({ length: 480 }, (_, i) =>
        Math.abs(pcm.readInt16LE((t * 16000 + i) * 2)),
      ).some((n) => n > 8000),
    );
  await click("Done");
  await click("Export video");
  await dialog
    .getByRole("combobox", { name: "Format", exact: true })
    .selectOption("WebM");
  await field("Range").selectOption("1");
  await dialog.getByLabel("End (s)", { exact: true }).fill("1");
  await dialog
    .getByRole("combobox", { name: "Resolution" })
    .selectOption("720");
  const webm = p.waitForEvent("download", { timeout: 30000 });
  webm.catch(() => {});
  await click("Export WebM");
  const file = "node_modules/recap-explicit.webm";
  await (await webm).saveAs(file);
  const codecs = execFileSync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "stream=codec_name",
    file,
  ]).toString();
  console.log(codecs);
  assert.match(codecs, /vp8/);
  assert.match(codecs, /opus/);
  await click("Done");
  for (const width of [320, 390, 768, 1024, 1130, 1360]) {
    await p.setViewportSize({ width, height: 844 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "overflow at " + width,
    );
  }
  console.log("Local requests", requests.length);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  server.httpServer.close();
}
