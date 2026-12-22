export const heights = { "720p": 720, "1080p": 1080, "1440p": 1440, "4K": 2160 } as const;
export type Size = keyof typeof heights;

/** Even numbers of pixels, as the encoders want them. The name of the size is the shorter side. */
export function pixelsFor(size: Size, ratio: number): { width: number; height: number } {
  const short = heights[size];
  const even = (value: number) => Math.round(value / 2) * 2;
  return ratio >= 1 ? { width: even(short * ratio), height: short } : { width: short, height: even(short / ratio) };
}
