import { encode } from "./encode";
self.onmessage = async ({ data: { project, settings, pcm } }) => {
  try {
    const blob = await encode(
      project,
      settings,
      (stage, done) => self.postMessage({ stage, done }),
      pcm,
    );
    self.postMessage({ blob });
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) });
  }
};
