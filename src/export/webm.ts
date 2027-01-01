import type { Stream } from "./mp4";
import type { AudioStream } from "./sound";
import type { Settings } from "./settings";
// EBML elements use big-endian IDs and variable-length sizes.
function integer(
  n: number,
  width = Math.max(1, Math.ceil(Math.log2(n + 1) / 8)),
) {
  const b = new Uint8Array(width);
  for (let i = width - 1; i >= 0; i--) {
    b[i] = n % 256;
    n = Math.floor(n / 256);
  }
  return b;
}
function element(
  id: number,
  ...items: (Blob | Uint8Array<ArrayBuffer> | number | string)[]
): Blob {
  const body = new Blob(
    items.map((x) => (typeof x === "number" ? integer(x) : x)),
  );
  const width = Math.ceil(Math.log2(body.size + 2) / 7);
  return new Blob([
    integer(id),
    integer(body.size + 2 ** (7 * width), width),
    body,
  ]);
}
function float(n: number) {
  const b = new DataView(new ArrayBuffer(8));
  b.setFloat64(0, n);
  return new Uint8Array(b.buffer);
}
export function webm(s: Settings, v: Stream, a?: AudioStream) {
  const header = element(
    0x1a45dfa3,
    element(0x4286, 1),
    element(0x42f7, 1),
    element(0x42f2, 4),
    element(0x42f3, 8),
    element(0x4282, "webm"),
    element(0x4287, 4),
    element(0x4285, 2),
  );
  const info = element(
    0x1549a966,
    element(0x2ad7b1, 1000000),
    element(0x4489, float((v.packets.length * 1000) / s.fps)),
    element(0x4d80, "Template Studio"),
    element(0x5741, "Template Studio"),
  );
  let trimNs = 0;
  const entries = [
    element(
      0xae,
      element(0xd7, 1),
      element(0x73c5, 1),
      element(0x83, 1),
      element(0x86, "V_VP8"),
      element(0x23e383, Math.round(1e9 / s.fps)),
      element(0xe0, element(0xb0, s.width), element(0xba, s.height)),
    ),
  ];
  if (a) {
    if (!a.config) throw Error("Missing Opus metadata.");
    const skip = a.config[10] + 256 * a.config[11];
    trimNs = Math.round(
      (a.packets.length * 0.02 - skip / 48000 - a.length / a.rate) * 1e9,
    );
    entries.push(
      element(
        0xae,
        element(0xd7, 2),
        element(0x73c5, 2),
        element(0x83, 2),
        element(0x86, "A_OPUS"),
        element(0x63a2, new Uint8Array(a.config)),
        element(0x56aa, Math.round((skip * 1e9) / 48000)),
        element(0x56bb, 80000000),
        element(0xe1, element(0xb5, float(48000)), element(0x9f, 2)),
      ),
    );
  }
  const packets = [
    ...v.packets.map((p) => ({ ...p, id: 1 })),
    ...(a?.packets ?? []).map((p, i) => ({ ...p, id: 2, time: i * 20000 })),
  ].sort((x, y) => x.time - y.time);
  const clusters: Blob[] = [];
  let blocks: Blob[] = [],
    base = 0;
  for (const packet of packets) {
    const t = Math.round(packet.time / 1000);
    if (
      blocks.length &&
      ((packet.id === 1 && packet.key) || t - base > 30000)
    ) {
      clusters.push(element(0x1f43b675, element(0xe7, base), ...blocks));
      blocks = [];
      base = t;
    }
    const last =
      packet.id === 2 && packet.data === a?.packets.at(-1)?.data && trimNs > 0;
    const block = element(
      last ? 0xa1 : 0xa3,
      integer(128 + packet.id),
      integer(t - base, 2),
      integer(!last && packet.key ? 128 : 0),
      packet.data,
    );
    blocks.push(
      last ? element(0xa0, block, element(0x75a2, integer(trimNs, 8))) : block,
    );
  }
  clusters.push(element(0x1f43b675, element(0xe7, base), ...blocks));
  return new Blob(
    [
      header,
      element(0x18538067, info, element(0x1654ae6b, ...entries), ...clusters),
    ],
    { type: "video/webm" },
  );
}
