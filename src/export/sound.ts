import type { Settings } from "./settings.ts";
import { us } from "./settings.ts";
import type { Stream } from "./mp4";
import type { Track } from "../engine/audio";
export function region(s: Settings, a: Track, rate: number) {
  const first = Math.round((a.start + s.start) * rate);
  return {
    first,
    length: Math.max(
      0,
      Math.round(Math.min(a.end, a.start + s.end) * rate) - first,
    ),
  };
}
export type PCM = { channels: Float32Array[]; rate: number };
export async function audioConfig(s: Settings, rate: number) {
  if (![44100, 48000].includes(rate) || typeof AudioData === "undefined")
    throw Error("Use 44.1 or 48 kHz device audio, or uncheck Include audio.");
  const config = {
    codec: s.webm ? "opus" : "mp4a.40.2",
    bitrate: s.audioRate,
    sampleRate: rate,
    numberOfChannels: 2,
  };
  if (
    typeof AudioEncoder === "undefined" ||
    !(await AudioEncoder.isConfigSupported(config).catch(() => null))?.supported
  )
    throw Error(
      "Audio encoder unavailable. Uncheck Include audio for silent video or switch format.",
    );
  return config;
}
export function prepare(buffer: AudioBuffer, a: Track, s: Settings): PCM {
  const rate = buffer.sampleRate;
  const { first, length } = region(s, a, rate);
  if (!length || length > rate * 300 || buffer.numberOfChannels > 2)
    throw Error(
      "Select up to five minutes of overlapping mono or stereo music, or uncheck Include audio.",
    );
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => {
    const data = new Float32Array(length);
    buffer.copyFromChannel(data, i, first);
    return data;
  });
  return { channels, rate };
}
export type AudioStream = Stream & {
  rate: number;
  length: number;
  delay: number;
};
export async function encodeSound(s: Settings, pcm: PCM, volume: number) {
  const { channels, rate } = pcm,
    length = channels[0].length;
  const config = await audioConfig(s, rate);
  const out: AudioStream = { rate, length, delay: 0, packets: [] };
  let error: Error | undefined;
  const encoder = new AudioEncoder({
    error: (e) => (error = e),
    output: (chunk, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d) out.config = new Uint8Array(d as ArrayBuffer);
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      out.packets.push({ data, time: chunk.timestamp, key: true });
    },
  });
  try {
    encoder.configure(config);
    const step = s.webm ? rate / 50 : 1024;
    for (let i = 0; i < length; i += step) {
      while (encoder.encodeQueueSize >= 12 && !error)
        await new Promise((r) => setTimeout(r, 4));
      if (error) throw error;
      const data = new Float32Array(step * 2);
      for (let c = 0; c < 2; c++) {
        const samples = channels[c] ?? channels[0];
        for (let j = 0; j < Math.min(step, length - i); j++)
          data[c * step + j] = samples[i + j] * volume;
      }
      const frame = new AudioData({
        data,
        format: "f32-planar",
        sampleRate: rate,
        numberOfFrames: step,
        numberOfChannels: 2,
        timestamp: us(i, rate),
      });
      try {
        encoder.encode(frame);
      } finally {
        frame.close();
      }
    }
    await encoder.flush();
    if (error) throw error;
    if (!out.packets.length) throw Error("No audio returned by encoder.");
    out.delay = Math.max(0, Math.round((-out.packets[0].time * rate) / 1e6));
    if (out.packets.length * step < length)
      throw Error("The audio encoder returned an incomplete track.");
    return out;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}
