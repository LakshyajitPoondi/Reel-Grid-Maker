import { chromium } from "playwright-core";
import { createServer } from "vite";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { wav } from "./sound.mjs";
import assert from "node:assert/strict";
const server = await createServer({ server: { port: 5298, hmr: false } });
await server.listen();
const b = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const p = await b.newPage();
  p.setDefaultTimeout(5000);
  await p.goto(server.resolvedUrls.local[0] + "year-recap");
  await p.locator(".thumb").first().waitFor();
  // The soundtrack card appears with your own photos or with a dropped track.
  await p.evaluate(
    async (bytes) => {
      const data = new DataTransfer();
      data.items.add(
        new File([Uint8Array.from(bytes)], "drop.MP3", {
          type: "application/octet-stream",
        }),
      );
      document
        .querySelector(".recap")
        .dispatchEvent(
          new DragEvent("drop", { dataTransfer: data, bubbles: true }),
        );
    },
    Array.from(wav(120).buffer),
  );
  await p.getByText("drop.MP3 ·", { exact: false }).waitFor();
  for (const ext of ["mp3", "wav", "m4a", "aac", "flac", "ogg", "opus"]) {
    const file = "node_modules/check." + ext;
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=4",
      file,
    ]);
    const [picker] = await Promise.all([
      p.waitForEvent("filechooser"),
      p
        .getByRole("button", {
          name: ext === "wav" ? "All files" : "Replace soundtrack",
          exact: true,
        })
        .click(),
    ]);
    await picker.setFiles(file);
    await p.getByText("check." + ext + " ·", { exact: false }).waitFor();
    console.log(ext, "OK");
  }
  assert.equal(await p.locator(".thumb").count(), 11);
  console.log("Drop passed");
} finally {
  await b.close();
  await server.close();
}
