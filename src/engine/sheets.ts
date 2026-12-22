// The colours a map can be printed in.
import { clamp } from "./numbers";

export type Sheet = {
  readonly dark: boolean;
  /** From the valley to the summits. The first one also covers everything beyond the land. */
  readonly tints: readonly [string, string, string, string];
  readonly line: string;
  readonly heavy: string;
  /** Edges that face the light, and those that do not. */
  readonly lit: string;
  readonly shade: string;
  /** The cut side of a layer, seen when the map is tilted. */
  readonly wall: string;
  readonly water: string;
  readonly shore: string;
  /** Names, title and markers, and the rim around them. */
  readonly ink: string;
  readonly halo: string;
  readonly route: string;
  readonly rival: string;
  readonly casing: string;
  /** The way still to go. */
  readonly ahead: string;
  /** The profile along the lower edge and the numbers in it. */
  readonly ridge: string;
  readonly ridgeInk: string;
  readonly ridgeQuiet: string;
};

export const sheets = {
  Meadow: {
    dark: false,
    tints: ["#dbe5cd", "#e3ead9", "#eff3e6", "#fbfcf7"],
    line: "#b9c8a8",
    heavy: "#93a881",
    lit: "#fbfcf7",
    shade: "#94a983",
    wall: "#9db08d",
    water: "#8fc0d4",
    shore: "#3e86a6",
    ink: "#1e3b2f",
    halo: "#eef2e5",
    route: "#cc3b22",
    rival: "#22688a",
    casing: "#fbfcf7",
    ahead: "#1e3b2f",
    ridge: "#1e3b2f",
    ridgeInk: "#fbfcf7",
    ridgeQuiet: "#b9c8a8",
  },
  "Night hike": {
    dark: true,
    tints: ["#0f1d17", "#14271f", "#1c342a", "#2a4a3c"],
    line: "#274235",
    heavy: "#41614f",
    lit: "#567a66",
    shade: "#0b1712",
    wall: "#0a1510",
    water: "#17445a",
    shore: "#4f9dbd",
    ink: "#f1f5ec",
    halo: "#12221b",
    route: "#ff6b4a",
    rival: "#7cc6e6",
    casing: "#12221b",
    ahead: "#b9c8a8",
    ridge: "#0a1510",
    ridgeInk: "#f6f9f0",
    ridgeQuiet: "#8fa698",
  },
  Glacier: {
    dark: false,
    tints: ["#cfdfe8", "#dfeaf0", "#eff5f8", "#ffffff"],
    line: "#a9c3d2",
    heavy: "#7fa2b6",
    lit: "#ffffff",
    shade: "#86a7ba",
    wall: "#8eadbf",
    water: "#6da7c6",
    shore: "#2a6789",
    ink: "#13304a",
    halo: "#eef5f9",
    route: "#c2185b",
    rival: "#1f5fae",
    casing: "#ffffff",
    ahead: "#13304a",
    ridge: "#13304a",
    ridgeInk: "#ffffff",
    ridgeQuiet: "#a9c3d2",
  },
  Mirage: {
    dark: false,
    tints: ["#efc48d", "#f4d3a3", "#f9e2bd", "#fdf2da"],
    line: "#dca86c",
    heavy: "#bd8248",
    lit: "#fff4dc",
    shade: "#c08a52",
    wall: "#c48e57",
    water: "#7fb9b4",
    shore: "#2f7f7d",
    ink: "#4b1f2d",
    halo: "#fae6c6",
    route: "#7b1e6a",
    rival: "#0f6f73",
    casing: "#fff6e4",
    ahead: "#4b1f2d",
    ridge: "#4b1f2d",
    ridgeInk: "#fff4dc",
    ridgeQuiet: "#e0b184",
  },
  Lagoon: {
    dark: true,
    tints: ["#0b3a4a", "#0f4a5b", "#16606f", "#237a83"],
    line: "#1d6473",
    heavy: "#3b8c97",
    lit: "#6fbdbf",
    shade: "#07303d",
    wall: "#062833",
    water: "#062430",
    shore: "#59b7c4",
    ink: "#f3fbf7",
    halo: "#0c4354",
    route: "#ffd23f",
    rival: "#ff8f70",
    casing: "#08303d",
    ahead: "#bfe5e1",
    ridge: "#062833",
    ridgeInk: "#f3fbf7",
    ridgeQuiet: "#8fc6c6",
  },
} as const satisfies Record<string, Sheet>;
export type SheetName = keyof typeof sheets;
export const sheetNames = Object.keys(sheets) as SheetName[];

const channels = (colour: string) => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));

/** Between two colours written as #rrggbb. */
export function blend(from: string, to: string, share: number): string {
  const a = channels(from);
  const b = channels(to);
  return `#${a.map((value, index) => Math.round(value + (b[index] - value) * clamp(share)).toString(16).padStart(2, "0")).join("")}`;
}

/** Heights on the contour lines: quieter than the names, and still to be read on every layer. */
export const levelInk = (sheet: Sheet): string => blend(sheet.dark ? sheet.lit : sheet.shade, sheet.ink, 0.45);

/** The colour of a layer between the valley (0) and the summits (1). */
export function tint(sheet: Sheet, share: number): string {
  const at = clamp(share) * (sheet.tints.length - 1);
  const from = Math.min(sheet.tints.length - 2, Math.floor(at));
  return blend(sheet.tints[from], sheet.tints[from + 1], at - from);
}
