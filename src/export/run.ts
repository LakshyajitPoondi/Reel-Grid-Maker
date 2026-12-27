import { analyzePhoto } from "../engine/tiles";
import { currentSound } from "../engine/audio";
import type { Project } from "../project";
import { prepare } from "./sound";
import type { Settings } from "./settings";
export function run(
  project: Project,
  settings: Settings,
  signal: AbortSignal,
  progress: (stage: string, done: number) => void,
) {
  signal.throwIfAborted();
  const buffer = currentSound()?.buffer;
  if (settings.audioRate && (!buffer || !project.audio || project.audio.muted))
    throw Error("Soundtrack changed. Check audio settings.");
  const pcm = settings.audioRate
    ? prepare(buffer!, project.audio!, settings)
    : undefined;
  const worker = new Worker(new URL("./worker.ts", import.meta.url), {
    type: "module",
  });
  let abort: () => void, timeout: ReturnType<typeof setTimeout>;
  return new Promise<Blob>((resolve, reject) => {
    function watchdog() {
      clearTimeout(timeout);
      timeout = setTimeout(
        () => reject(Error("The local encoder stopped responding.")),
        90000,
      );
    }
    watchdog();
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort);
    worker.onerror = (e) =>
      reject(Error(e.message || "Export worker unavailable."));
    worker.onmessageerror = () => reject(Error("Cannot read exported file."));
    worker.onmessage = ({ data }) => {
      watchdog();
      if (data.error) reject(Error(data.error));
      else if (data.blob) resolve(data.blob);
      else progress(data.stage, data.done);
    };
    // Structured cloning snapshots all settings, sample bitmaps and immutable File handles.
    // Imported originals are decoded on demand, so leave editor bitmaps on this thread.
    worker.postMessage(
      {
        project: {
          ...project,
          photos: project.photos.map((p) => ({
            ...p,
            analysis: project.engine ? analyzePhoto(project, p) : undefined,
            thumb: "",
            bitmap: p.file ? undefined : p.bitmap,
          })),
        },
        settings,
        pcm,
      },
      pcm?.channels.map((c) => c.buffer as ArrayBuffer) ?? [],
    );
  }).finally(() => {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
    worker.terminate();
  });
}
