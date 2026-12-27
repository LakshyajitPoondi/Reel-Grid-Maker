export const patterns = [
  "Left to right",
  "Right to left",
  "Top to bottom",
  "Bottom to top",
  "Top left ↘",
  "Top right ↙",
  "Bottom left ↗",
  "Bottom right ↖",
  "Clockwise spiral",
  "Counterclockwise spiral",
  "Inward ripple",
  "Outward ripple",
  "Centre out",
  "Outside in",
  "Checkerboard",
  "Sequential",
  "Seeded random",
] as const;
export type Pattern = (typeof patterns)[number];
export function sequence(
  rows: number,
  cols: number,
  pattern: Pattern,
  seed: number,
): number[][] {
  const ids = Array.from({ length: rows * cols }, (_, i) => i);
  if (pattern === "Seeded random") {
    for (let i = ids.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((seed / 4294967296) * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids.map((i) => [i]);
  }
  if (pattern.includes("spiral")) {
    const order: number[][] = [];
    const clockwise = pattern === "Clockwise spiral";
    const width = clockwise ? cols : rows;
    let right = width - 1,
      bottom = (clockwise ? rows : cols) - 1,
      left = 0,
      top = 0;
    function push(x: number, y: number) {
      order.push([clockwise ? y * cols + x : x * cols + y]);
    }
    while (left <= right && top <= bottom) {
      for (let x = left; x <= right; x++) push(x, top);
      top++;
      for (let y = top; y <= bottom; y++) push(right, y);
      right--;
      if (top <= bottom) {
        for (let x = right; x >= left; x--) push(x, bottom);
        bottom--;
      }
      if (left <= right) {
        for (let y = bottom; y >= top; y--) push(left, y);
        left++;
      }
    }
    return order;
  }
  function rank(i: number) {
    const x = i % cols,
      y = Math.floor(i / cols),
      dx = 2 * x - cols + 1,
      dy = 2 * y - rows + 1;
    const edge = Math.min(x, y, cols - 1 - x, rows - 1 - y);
    switch (pattern) {
      case "Left to right":
        return x;
      case "Right to left":
        return -x;
      case "Top to bottom":
        return y;
      case "Bottom to top":
        return -y;
      case "Top left ↘":
        return x + y;
      case "Top right ↙":
        return y - x;
      case "Bottom left ↗":
        return x - y;
      case "Bottom right ↖":
        return -x - y;
      case "Inward ripple":
        return -(dx * dx + dy * dy);
      case "Outward ripple":
        return dx * dx + dy * dy;
      case "Centre out":
        return -edge;
      case "Outside in":
        return edge;
      case "Checkerboard":
        return (x + y) % 2;
      default:
        return i;
    }
  }
  const groups = new Map<number, number[]>();
  for (const i of ids) {
    const key = rank(i);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(i);
  }
  return [...groups.keys()]
    .sort((a, b) => a - b)
    .map((key) => groups.get(key)!);
}
