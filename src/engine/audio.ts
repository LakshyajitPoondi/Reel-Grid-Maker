import { useProject } from "../store.ts";
const extensions = [
  ".mp3",
  ".wav",
  ".wave",
  ".m4a",
  ".aac",
  ".flac",
  ".ogg",
  ".oga",
  ".opus",
  ".weba",
  ".aif",
  ".aiff",
  ".caf",
  ".m4b",
  ".mp2",
  ".wma",
];
export const audioAccept = ["audio/*", "audio/mpeg", ...extensions].join(",");
export const isAudio = (file: File) =>
  file.type.startsWith("audio/") ||
  extensions.some((ext) => file.name.toLowerCase().endsWith(ext));
export const reliable = 0.58;
export type Detection = { bpm: number; markers: number[]; confidence: number };
export type Track = {
  id: number;
  name: string;
  duration: number;
  start: number;
  end: number;
  volume: number;
  muted: boolean;
  edits?: import("./markers.ts").Marker[];
  anchor?: number;
  auto: boolean;
  offset: number;
  detected?: Detection;
  peaks?: Float32Array;
};
export type Sound = { buffer: AudioBuffer; ctx: AudioContext; gain: GainNode };
let sound: Sound | undefined,
  revision = 0;
export function currentSound() {
  return sound;
}
export function release(old?: Sound) {
  if (old) {
    old.gain.disconnect();
    void old.ctx.close();
  }
}
// Every browser resamples to this on import, and both AAC and Opus accept it.
const soundRate = 48000;
function stereo(buffer: AudioBuffer) {
  const mix = new OfflineAudioContext(2, buffer.length, buffer.sampleRate);
  const source = mix.createBufferSource();
  source.buffer = buffer;
  source.connect(mix.destination);
  source.start();
  return mix.startRendering();
}
export async function decodeSound(file: File): Promise<Sound> {
  if (!file.size) throw Error("Cannot decode an empty audio file.");
  // The default is the audio device's own rate, which encoders may not accept.
  const ctx = new AudioContext({ sampleRate: soundRate });
  try {
    let buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    if (buffer.duration < 0.01) throw Error();
    if (buffer.numberOfChannels > 2) buffer = await stereo(buffer);
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    return { ctx, gain, buffer };
  } catch {
    void ctx.close();
    throw Error(
      "Cannot decode " +
        file.name +
        ". Check that it plays locally or try a WAV or MP3 copy.",
    );
  }
}
export async function importTrack(file: File) {
  const id = ++revision;
  try {
    const next = await decodeSound(file);
    if (id !== revision) return release(next);
    const old = sound;
    sound = next;
    const { buffer } = next;
    const p = useProject.getState();
    useProject.setState({
      audio: {
        id,
        name: file.name,
        duration: buffer.duration,
        start: 0,
        end: buffer.duration,
        volume: 1,
        muted: false,
        auto: true,
        offset: 0,
      },
      timing: {
        ...p.timing,
        mode: "BPM",
        byTiles: false,
        beats: p.engine ? p.timing.beats : beatSpeeds[p.speed],
        loop: p.engine ? p.timing.loop : false,
      },
    });
    release(old);
  } catch {
    if (id === revision)
      throw Error(
        "Cannot decode this audio. Check the file or try a WAV or MP3 supported by your browser.",
      );
  }
}
export const beatSpeeds = { Slow: 8, Normal: 4, Fast: 2 };
export function removeTrack() {
  ++revision;
  const old = sound;
  sound = undefined;
  useProject.setState((p) => ({
    audio: undefined,
    timing: p.engine ? p.timing : { ...p.timing, mode: "Fixed" },
  }));
  release(old);
}
