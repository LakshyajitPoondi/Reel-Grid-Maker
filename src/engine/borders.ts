// Require a near-white strip on every side and reject blank or oversized mattes.
export function detectBorder(data: Uint8ClampedArray, n: number) {
  function edge(start: number, along: number, inward: number) {
    for (let d = 0; d <= n * 0.22; d++) {
      let white = 0;
      for (let k = 0; k < n; k++) {
        const i = 4 * (start + d * inward + k * along);
        if (
          Math.min(data[i], data[i + 1], data[i + 2]) >= 245 &&
          data[i + 3] >= 245
        )
          white++;
      }
      if (white < n * 0.985) return d;
    }
    return 0;
  }
  const sides = [
    edge(0, n, 1),
    edge(0, 1, n),
    edge(n - 1, n, -1),
    edge(n * (n - 1), 1, -n),
  ];
  return sides.every((x) => x >= 2)
    ? sides.map((x) => (x + 0.5) / n)
    : undefined;
}
