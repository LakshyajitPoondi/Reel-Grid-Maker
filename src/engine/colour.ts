const linear = Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
export function labAt(pixels: Uint8ClampedArray, i: number) {
  const r = linear[pixels[i * 4]],
    g = linear[pixels[i * 4 + 1]],
    b = linear[pixels[i * 4 + 2]];
  const l = Math.cbrt(0.412221 * r + 0.536333 * g + 0.051446 * b),
    m = Math.cbrt(0.211903 * r + 0.6807 * g + 0.107397 * b),
    s = Math.cbrt(0.088302 * r + 0.281719 * g + 0.629979 * b);
  const lab = [
    0.210454 * l + 0.793618 * m - 0.004072 * s,
    1.977998 * l - 2.428592 * m + 0.450594 * s,
    0.025904 * l + 0.782772 * m - 0.808676 * s,
  ];
  return lab;
}
// OKLab global and quadrant means, average chroma and strongest colour cluster.
export function features(pixels: Uint8ClampedArray, side: number) {
  const result = Array(16).fill(0);
  const buckets = new Map<string, number[]>();
  for (let i = 0; i < side * side; i++) {
    const lab = labAt(pixels, i);
    const key = lab.map((v) => Math.floor(v * 6 + 0.5)).join(",");
    const bin = buckets.get(key) ?? [0, 0, 0, 0];
    bin[3]++;
    buckets.set(key, bin);
    const region =
      1 + Number(i % side >= side / 2) + 2 * Number(i >= (side * side) / 2);
    lab.forEach((v, j) => {
      bin[j] += v;
      result[j] += v;
      result[region * 3 + j] += v * 2;
    });
    result[15] += Math.hypot(lab[1], lab[2]);
  }
  const dominant = [...buckets.values()].sort((a, b) => b[3] - a[3])[0];
  return [
    ...result.map((v) => v / (side * side)),
    ...dominant.slice(0, 3).map((v) => (0.6 * v) / dominant[3]),
  ];
}
export function colourSort<T extends { features: number[] }>(items: T[]) {
  if (items.length < 2) return items.slice();
  const photos = items.slice().sort((a, b) => {
    for (let i = 0; i < a.features.length; i++) {
      const d = a.features[i] - b.features[i];
      if (d) return d;
    }
    return 0;
  });
  const dist = photos.map((a) =>
    photos.map((b) =>
      Math.hypot(...a.features.map((v, i) => v - b.features[i])),
    ),
  );
  let best: number[] = [],
    cost = Infinity;
  // Try every start, then reverse segments where this shortens the path.
  for (let start = 0; start < photos.length; start++) {
    const path = [start],
      left = new Set(photos.keys());
    left.delete(start);
    while (left.size) {
      const row = dist[path.at(-1)!];
      const next = [...left].reduce((a, b) => (row[a] <= row[b] ? a : b));
      path.push(next);
      left.delete(next);
    }
    for (let i = 1; i < path.length - 1; i++)
      for (let j = i + 1; j < path.length; j++) {
        const a = path[i - 1],
          b = path[i],
          c = path[j],
          d = path[j + 1];
        if (dist[a][c] + (dist[b][d] ?? 0) < dist[a][b] + (dist[c][d] ?? 0))
          path.splice(i, j - i + 1, ...path.slice(i, j + 1).reverse());
      }
    const length = path
      .slice(1)
      .reduce((sum, v, i) => sum + dist[path[i]][v], 0);
    if (length < cost) {
      best = path;
      cost = length;
    }
  }
  return best.map((i) => photos[i]);
}
