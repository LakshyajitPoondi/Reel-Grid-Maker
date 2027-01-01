// Renders the home page previews from the real engines: node scripts/previews.mjs
// Name a template to render only that one: node scripts/previews.mjs year-recap
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5990, hmr: false },
});
await server.listen();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
const targets = {
  // Frames are drawn at engine size, then scaled by FFmpeg.
  grid: { fps: 30, scale: 720, crf: 27, poster: 1.2 },
  "year-recap": { fps: 30, scale: 1080, crf: 24, poster: 5 },
};
try {
  await Promise.all(
    Object.entries(targets)
      .filter(([id]) => !process.argv[2] || id === process.argv[2])
      .map(async ([id, { fps, scale, crf, poster }]) => {
        const page = await browser.newPage();
        await page.goto(server.resolvedUrls.local[0] + id);
        await page.locator(".thumb").first().waitFor();
        await page.evaluate(() => document.fonts.ready);
        const total = await page.evaluate(async (id) => {
          const canvas = new OffscreenCanvas(1, 1);
          if (id === "grid") {
            const { useProject } = await import("/src/store.ts");
            const { renderFrame } = await import("/src/engine/renderer.ts");
            const { timing } = await import("/src/engine/timing.ts");
            const { formats } = await import("/src/project.ts");
            const p = useProject.getState();
            const project = {
              ...p,
              timing: { ...p.timing, loop: true },
              grain: { ...p.grain, enabled: false },
            };
            [canvas.width, canvas.height] = formats[p.format];
            window.draw = (t) => renderFrame(t, project, canvas);
            window.canvas = canvas;
            return timing(project).total;
          }
          const { useRecap } = await import("/src/recap/player.ts");
          const { renderYearRecapFrame } = await import("/src/recap/render.ts");
          const { PreviewPool } = await import("/src/recap/frames.ts");
          const { formats } = await import("/src/project.ts");
          const pool = new PreviewPool();
          const project = {
            ...useRecap.getState(),
            // Home tiles are square. Keep the year clear of the hiker.
            format: "1:1",
            y: 0.7,
            ending: "Seamless loop",
            grain: { ...useRecap.getState().grain, intensity: 0 },
          };
          [canvas.width, canvas.height] = formats[project.format];
          window.draw = (t) =>
            renderYearRecapFrame(project, t, canvas, "export", pool, false);
          window.canvas = canvas;
          return project.duration;
        }, id);
        const out = "public/previews/" + id;
        const ffmpeg = spawn(
          "ffmpeg",
          // prettier-ignore
          ["-v","error","-y","-f","image2pipe","-c:v","mjpeg","-framerate",String(fps),"-i","-",
       "-vf",`scale=${scale}:-2:flags=lanczos,format=yuv420p`,"-c:v","libx264","-preset","veryslow",
       "-crf",String(crf),"-movflags","+faststart","-map_metadata","-1",out + ".mp4"],
          { stdio: ["pipe", "inherit", "inherit"] },
        );
        const frames = Math.round(total * fps);
        for (let i = 0; i < frames; i++) {
          const jpeg = await page.evaluate(async (t) => {
            await window.draw(t);
            const blob = await window.canvas.convertToBlob({
              type: "image/jpeg",
              quality: 0.96,
            });
            const url = new FileReader();
            await new Promise((done) => {
              url.onload = done;
              url.readAsDataURL(blob);
            });
            return url.result.split(",")[1];
          }, i / fps);
          if (!ffmpeg.stdin.write(Buffer.from(jpeg, "base64")))
            await once(ffmpeg.stdin, "drain");
        }
        ffmpeg.stdin.end();
        const [code] = await once(ffmpeg, "close");
        if (code) throw Error("FFmpeg failed");
        // prettier-ignore
        execFileSync("ffmpeg", ["-v","error","-y","-ss",String(poster),"-i",out + ".mp4","-frames:v","1","-q:v","5",out + ".jpg"]);
        console.log(id, frames + " frames");
        await page.close();
      }),
  );
} finally {
  await browser.close();
  await server.close();
}
