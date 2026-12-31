import { formats, type Format } from "../project.ts";
export const rates = [24, 25, 30, 50, 60];
export const qualities = { Standard: 0.115, High: 0.19, Maximum: 0.32 };
export type Settings = {
  width: number;
  height: number;
  fps: number;
  start: number;
  end: number;
  bitrate: number;
  webm: boolean;
  audioRate: number;
};
export function size(format: Format, short: number) {
  const [w, h] = formats[format];
  return [w, h].map((n) => Math.round((n * short) / 1080));
}
export function frameCount({
  start,
  end,
  fps,
}: Pick<Settings, "start" | "end" | "fps">) {
  return Math.ceil((end - start) * fps - 1e-8);
}
export const us = (i: number, rate: number) => Math.round((i * 1e6) / rate);
export function recommend(
  w: number,
  h: number,
  fps: number,
  q: keyof typeof qualities,
  grain: boolean,
) {
  return (
    Math.min(
      160,
      Math.max(
        1,
        Math.round(
          (w *
            h *
            30 *
            Math.pow(fps / 30, 0.72) *
            qualities[q] *
            (grain ? 1.35 : 1)) /
            1e6,
        ),
      ),
    ) * 1e6
  );
}
export function valid(s: Settings, format: Format, total: number) {
  const [w, h] = formats[format];
  return (
    rates.includes(s.fps) &&
    s.start >= 0 &&
    s.end <= total &&
    frameCount(s) > 0 &&
    s.width * h === s.height * w &&
    [s.width, s.height].every((n) => n >= 128 && n <= 3840 && n % 2 === 0) &&
    s.width * s.height <= 3840 * 2160 &&
    s.bitrate >= 1e6 &&
    s.bitrate <= 160e6
  );
}
export function configs(s: Settings): VideoEncoderConfig[] {
  const { width, height, fps: framerate, bitrate } = s;
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16),
    speed = blocks * framerate;
  const level =
    blocks <= 3600 && speed <= 108000 && bitrate <= 14e6
      ? "1f"
      : blocks <= 8192 && speed <= 245760 && bitrate <= 20e6
        ? "28"
        : blocks <= 8704 && speed <= 522240 && bitrate <= 50e6
          ? "2a"
          : blocks <= 22080 && speed <= 589824 && bitrate <= 100e6
            ? "32"
            : speed <= 983040
              ? "33"
              : "34";
  return (s.webm ? ["vp8"] : ["avc1.4200" + level, "avc1.6400" + level]).map(
    (codec) => ({
      codec,
      width,
      height,
      framerate,
      bitrate,
      latencyMode: "realtime",
      hardwareAcceleration: "no-preference",
      ...(s.webm ? {} : { avc: { format: "avc" as const } }),
    }),
  );
}
export async function probe(s: Settings) {
  if (
    typeof VideoEncoder === "undefined" ||
    typeof VideoFrame === "undefined" ||
    typeof OffscreenCanvas === "undefined" ||
    typeof Worker === "undefined"
  )
    throw Error(
      "Export needs WebCodecs, workers and OffscreenCanvas. Try Chrome or Edge over HTTPS.",
    );
  const [first] = await usable(configs(s));
  if (first) return first;
  throw Error(
    "Unsupported video settings. Try a smaller size, lower frame rate or another format.",
  );
}
async function usable(list: VideoEncoderConfig[]) {
  const checks = await Promise.all(
    list.map((config) =>
      VideoEncoder.isConfigSupported(config)
        .then((r) => !!r.supported)
        .catch(() => false),
    ),
  );
  return list.filter((_, i) => checks[i]);
}
// Encoders to try in order. A hardware encoder keeps 4K close to real time
// and has the bandwidth for High profile. The software one remains a fallback.
export async function encoders(s: Settings) {
  await probe(s);
  const list = configs(s);
  const hardware = [...list]
    .reverse()
    .map((c) => ({ ...c, hardwareAcceleration: "prefer-hardware" as const }));
  return usable([...hardware, ...list]);
}
