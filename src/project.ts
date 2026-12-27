import type { Pattern } from "./engine/patterns.ts";
export const formats = {
  "9:16": [1080, 1920],
  "16:9": [1920, 1080],
  "4:3": [1440, 1080],
  "4:5": [1080, 1350],
  "3:2": [1620, 1080],
  "2:3": [1080, 1620],
  "1:1": [1080, 1080],
  "3:4": [1080, 1440],
} as const;
export type Format = keyof typeof formats;
export type Photo = {
  borderCrop?: number[];
  trimBorder?: boolean;
  id?: number;
  aspect?: number;
  analysis?: import("./engine/tiles.ts").Analysis;
  rotation?: number;
  flipX?: boolean;
  flipY?: boolean;
  name: string;
  file?: File;
  features: number[];
  fit?: Project["fit"];
  bitmap: ImageBitmap;
  thumb: string;
  x: number;
  y: number;
  zoom: number;
};
export interface Project {
  engine?: import("./engine/editorial.ts").Engine;
  audio?: import("./engine/audio.ts").Track;
  photos: Photo[];
  format: Format;
  fit: "Cover" | "Contain";
  grid: {
    width: number;
    height: number;
    left: number;
    top: number;
    radius: number;
    gapColor: string;
    background: string;
    visible: boolean;
    border: number;
    borderColor: string;
    rows: number;
    cols: number;
    square: boolean;
    gapX: number;
    gapY: number;
    padding: number;
    lines: boolean;
    color: string;
    opacity: number;
    thickness: number;
  };
  pattern: Pattern | "Auto mix" | "Custom";
  animation: Animation;
  custom: number[][];
  overrides: Record<number, Override>;
  output: {
    width: number;
    height: number;
    fps: number;
    start: number;
    end: number | null;
    audio: boolean;
    quality: string;
  };
  density: keyof typeof import("./engine/grid.ts").densities;
  speed: keyof typeof import("./engine/quick.ts").speeds;
  grain: import("./engine/grain.ts").Grain;
  seed: number;
  timing: {
    mode: "Fixed" | "BPM";
    duration: number;
    hold: number;
    bpm: number;
    beats: number;
    byTiles: boolean;
    tiles: number;
    loop: boolean;
    subdivision: number;
    fade: boolean;
  };
}

export const effects = [
  "Hard cut",
  "Crossfade",
  "Horizontal slide",
  "Vertical slide",
  "Horizontal flip",
  "Vertical flip",
  "Scale",
] as const;
export interface Animation {
  effect: (typeof effects)[number];
  ease: "Linear" | "Ease in" | "Ease out" | "Ease in-out";
  length: number;
  reverse: boolean;
  backward: boolean;
  size: number;
  delay: number;
}
export type Override = {
  pattern?: Project["pattern"];
  animation?: Partial<Animation>;
  timing?: Partial<Project["timing"]>;
};
