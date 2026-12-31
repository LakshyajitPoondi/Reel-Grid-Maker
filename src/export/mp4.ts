import type { Settings } from "./settings";
export type Packet = {
  data: Uint8Array<ArrayBuffer>;
  time: number;
  key: boolean;
};
export type Stream = { packets: Packet[]; config?: Uint8Array };
const bytes = (...n: number[]) => new Uint8Array(n);
const u16 = (n: number) => bytes(n >> 8, n);
const u32 = (n: number) => bytes(n >>> 24, n >>> 16, n >>> 8, n);
const str = (s: string) => new TextEncoder().encode(s);
function join(...a: Uint8Array[]) {
  const result = new Uint8Array(a.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of a) {
    result.set(p, i);
    i += p.length;
  }
  return result;
}
const zeros = (n: number) => new Uint8Array(n);
const box = (name: string, ...args: Uint8Array[]) =>
  join(u32(8 + args.reduce((n, a) => n + a.length, 0)), str(name), ...args);
const full = (name: string, ...args: Uint8Array[]) =>
  box(name, u32(0), ...args);
const matrix = join(
  u32(65536),
  zeros(12),
  u32(65536),
  zeros(12),
  u32(0x40000000),
);
const ref = join(zeros(6), u16(1));
function table(values: number[]) {
  const data = new DataView(new ArrayBuffer(values.length * 4));
  values.forEach((v, i) => data.setUint32(i * 4, v));
  return join(u32(values.length), new Uint8Array(data.buffer));
}
import type { AudioStream } from "./sound";
// MPEG-4 Systems descriptors for raw AAC access units.
function descriptor(id: number, ...parts: Uint8Array[]) {
  const body = join(...parts);
  if (body.length >= 128) throw Error("Unexpected AAC configuration.");
  return join(bytes(id, body.length), body);
}
const aacRates = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025,
  8000,
];
// WebCodecs should describe AAC with a bare AudioSpecificConfig. Chrome on
// Windows hands over Media Foundation's complete ES descriptor instead, and
// players treat a track that embeds it as silent. Unwrap that, and fall back
// to the AAC-LC stereo configuration that was requested from the encoder.
export function aacConfig(
  description: Uint8Array | undefined,
  rate: number,
): Uint8Array {
  const valid = (c?: Uint8Array): c is Uint8Array =>
    !!c &&
    c.length >= 2 &&
    c.length < 64 &&
    c[0] >> 3 === 2 &&
    (((c[0] & 7) << 1) | (c[1] >> 7)) < aacRates.length &&
    ((c[1] >> 3) & 15) > 0;
  function unwrap(d: Uint8Array) {
    let i = 0;
    while (i < d.length) {
      const tag = d[i++];
      let size = 0,
        byte: number;
      do {
        byte = d[i++];
        size = (size << 7) | (byte & 127);
      } while (byte & 128 && i < d.length);
      if (tag === 5) return d.slice(i, i + size);
      if (tag === 3) {
        const flags = d[i + 2];
        i += 3 + (flags & 128 ? 2 : 0) + (flags & 32 ? 2 : 0);
        if (flags & 64) i += 1 + d[i];
      } else if (tag === 4) i += 13;
      else i += size;
    }
  }
  const config =
    description?.[0] === 3 ? unwrap(description) : description?.slice();
  if (valid(config)) return config;
  const index = aacRates.indexOf(rate);
  if (index < 0) throw Error("Unexpected AAC configuration.");
  return bytes((2 << 3) | (index >> 1), ((index & 1) << 7) | (2 << 3));
}
function audioEntry(config: Uint8Array, rate: number, bitrate: number) {
  const decoder = descriptor(
    4,
    bytes(0x40, 0x15, 0, 0, 0),
    u32(bitrate),
    u32(bitrate),
    descriptor(5, config),
  );
  const esds = full(
    "esds",
    descriptor(3, u16(2), bytes(0), decoder, descriptor(6, bytes(2))),
  );
  return box(
    "mp4a",
    ref,
    zeros(8),
    u16(2),
    u16(16),
    zeros(4),
    u32(rate * 65536),
    esds,
  );
}
export function mp4(s: Settings, v: Stream, a?: AudioStream) {
  const { width: w, height: h, fps } = s;
  const ftyp = box("ftyp", str("isom"), u32(512), str("isomiso2avc1mp41"));
  const duration = Math.round((v.packets.length * 60000) / fps);
  const mvhd = full(
    "mvhd",
    zeros(8),
    u32(60000),
    u32(duration),
    u32(65536),
    u16(256),
    zeros(10),
    matrix,
    zeros(24),
    u32(3),
  );
  function track(stream: Stream, offset: number, audio?: AudioStream) {
    const { packets } = stream;
    const config = audio ? aacConfig(stream.config, audio.rate) : stream.config;
    if (!config?.length || !packets.length)
      throw Error("Missing encoder configuration or samples.");
    const scale = audio?.rate ?? 60000;
    const delta = audio ? 1024 : 60000 / fps;
    const length = audio
      ? Math.round((audio.length * 60000) / scale)
      : duration;
    const tkhd = box(
      "tkhd",
      u32(7),
      zeros(8),
      u32(audio ? 2 : 1),
      zeros(4),
      u32(length),
      zeros(12),
      u16(audio ? 256 : 0),
      zeros(2),
      matrix,
      u32(audio ? 0 : w * 65536),
      u32(audio ? 0 : h * 65536),
    );
    const mdhd = full(
      "mdhd",
      zeros(8),
      u32(scale),
      u32(packets.length * delta),
      u16(0x55c4),
      zeros(2),
    );
    const hdlr = full(
      "hdlr",
      zeros(4),
      str(audio ? "soun" : "vide"),
      zeros(13),
    );
    const dinf = box("dinf", full("dref", u32(1), box("url ", u32(1))));
    const entry = audio
      ? audioEntry(config, scale, s.audioRate)
      : box(
          "avc1",
          ref,
          zeros(16),
          u16(w),
          u16(h),
          u32(72 << 16),
          u32(72 << 16),
          zeros(4),
          u16(1),
          zeros(32),
          u16(24),
          u16(65535),
          box("avcC", config),
        );
    const stbl = box(
      "stbl",
      full("stsd", u32(1), entry),
      full("stts", u32(1), u32(packets.length), u32(delta)),
      audio
        ? zeros(0)
        : full(
            "stss",
            table(packets.flatMap((p, i) => (p.key ? [i + 1] : []))),
          ),
      full("stsc", u32(1), u32(1), u32(packets.length), u32(1)),
      full("stsz", u32(0), table(packets.map((p) => p.data.length))),
      full("stco", u32(1), u32(offset)),
    );
    const minf = box(
      "minf",
      audio ? full("smhd", zeros(4)) : box("vmhd", u32(1), zeros(8)),
      dinf,
      stbl,
    );
    const edits = audio
      ? box(
          "edts",
          full("elst", u32(1), u32(length), u32(audio.delay), u32(65536)),
        )
      : zeros(0);
    return box("trak", tkhd, edits, box("mdia", mdhd, hdlr, minf));
  }
  const data = v.packets.map((p) => p.data);
  const audioData = a?.packets.map((p) => p.data) ?? [];
  const len = data.reduce((n, a) => n + a.length, 8);
  const moov = box(
    "moov",
    mvhd,
    track(v, ftyp.length + 8),
    a ? track(a, ftyp.length + len, a) : zeros(0),
  );
  return new Blob(
    [
      ftyp,
      u32(audioData.reduce((n, x) => n + x.length, len)),
      str("mdat"),
      ...data,
      ...audioData,
      moov,
    ],
    { type: "video/mp4" },
  );
}
