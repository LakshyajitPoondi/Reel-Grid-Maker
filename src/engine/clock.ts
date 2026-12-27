import { position } from "./timing.ts";
export function readClock(
  now: number,
  anchor: number,
  offset: number,
  total: number,
  loop: boolean,
) {
  return position(offset + Math.max(0, now - anchor), total, loop);
}
export function songTime(time: number, start: number, end: number) {
  return Math.min(end, start + Math.max(0, time));
}
