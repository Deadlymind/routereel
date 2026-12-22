// What the map is drawn on. One drawing code serves two surfaces: a canvas for
// the screen, the video and the PNG, and an SVG document for the poster.

/** x' = a·x + c·y + e and y' = b·x + d·y + f, as in CSS. */
export type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];
export const still: Matrix = [1, 0, 0, 1, 0, 0];

/** One or more lines through points (x, y, x, y, …). Never changed after it is made, so a surface may keep it. */
export type Outline = { readonly parts: readonly Float32Array[]; readonly closed: boolean; readonly round: boolean };
export const outline = (parts: readonly Float32Array[], closed: boolean, round = false): Outline => ({ parts, closed, round });
export const polygon = (...points: number[]): Outline => outline([Float32Array.from(points)], true);

export type Pen = { colour: string; width: number; dash?: readonly number[]; cap?: "butt" | "round"; alpha?: number };
export type Letters = {
  size: number;
  weight: number;
  colour: string;
  align?: "left" | "center" | "right";
  /** A rim in the colour of the paper, so that a name stays readable on top of lines. */
  halo?: string;
  haloWidth?: number;
  /** Radians, clockwise. */
  turn?: number;
  alpha?: number;
  /** Digits that all take the same room, for numbers that run. */
  tabular?: boolean;
  rtl?: boolean;
};
export type Photograph = { readonly width: number; readonly height: number; readonly bitmap?: CanvasImageSource; readonly address?: string };

export interface Surface {
  readonly width: number;
  readonly height: number;
  fill(shape: Outline, matrix: Matrix, colour: string, alpha?: number): void;
  stroke(shape: Outline, matrix: Matrix, pen: Pen): void;
  disc(x: number, y: number, radius: number, colour: string, alpha?: number): void;
  text(text: string, x: number, y: number, letters: Letters): void;
  measure(text: string, size: number, weight: number, tabular?: boolean): number;
  /** A photo, cut to fill the box, turned around the middle of the box. */
  photo(photo: Photograph, x: number, y: number, width: number, height: number, turn?: number, alpha?: number): void;
  /** Everything drawn inside stays within this shape. */
  within(shape: Outline, draw: () => void): void;
}

export const place = ([a, b, c, d, e, f]: Matrix, x: number, y: number): [number, number] => [a * x + c * y + e, b * x + d * y + f];
