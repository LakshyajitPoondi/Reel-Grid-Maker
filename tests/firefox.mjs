// Smoke test stock Firefox with sample photos and return only test metrics over loopback.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "vite";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";

let complete;
const result = new Promise((resolve) => (complete = resolve));
const server = await createServer({
  server: { host: "127.0.0.1", port: 5198 },
  plugins: [
    {
      name: "firefox-smoke",
      configureServer(server) {
        server.middlewares.use("/__test", (req, res) => {
          complete(decodeURIComponent(req.url.slice(2)));
          res.end("ok");
        });
      },
      transformIndexHtml() {
        return [
          {
            tag: "script",
            attrs: { type: "module" },
            children: `(async()=>{
const {run}=await import('/src/export/run.ts')
const {useProject}=await import('/src/store.ts')
for(let i=0;i<100&&!useProject.getState().photos.length;i++)await new Promise(r=>setTimeout(r,80))
const p=useProject.getState()
const results=[p.photos.length,typeof VideoEncoder,typeof AudioEncoder]
for(const webm of [false,true]){
try{
const controller=new AbortController();setTimeout(()=>controller.abort(),6000);const blob=await run(p,{webm,start:0,end:.5,width:1080,height:1920,fps:30,bitrate:12000000,audioRate:0},controller.signal,()=>{})
const video=document.createElement('video')
video.src=URL.createObjectURL(blob)
await new Promise((resolve,reject)=>{setTimeout(()=>reject(Error('decode timeout')),3500);video.onloadeddata=resolve;video.load();video.onerror=()=>reject(Error('Cannot decode '+blob.type))})
results.push([blob.type,blob.size,video.videoWidth,video.duration])
URL.revokeObjectURL(video.src)
}catch(e){results.push(e.message)}
}

return results
})().catch(e=>[e.message]).then(result=>fetch('/__test?'+encodeURIComponent(JSON.stringify(result))))`,
          },
        ];
      },
    },
  ],
});
await server.listen();
const profile = mkdtempSync(resolve("node_modules/firefox-test-"));
const proc = spawn(
  process.env.FIREFOX || "C:/Program Files/Mozilla Firefox/firefox.exe",
  [
    "-headless",
    "-no-remote",
    "-profile",
    profile,
    server.resolvedUrls.local[0],
  ],
  { windowsHide: true },
);
proc.stderr.on("data", (data) => console.log(String(data).slice(0, 180)));
let timer;
try {
  const report = await Promise.race([
    result,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error("Firefox timed out")), 40000);
    }),
  ]);
  console.log(report);
  if (!JSON.parse(report).some((x) => Array.isArray(x) && x[2] === 1080))
    throw Error("Neither format decoded.");
} finally {
  clearTimeout(timer);
  if (proc.exitCode === null) {
    proc.kill();
    await once(proc, "exit");
  }
  await server.close();
  await wait(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
