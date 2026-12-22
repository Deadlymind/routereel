import { describe, expect, it } from "vitest";
import { levelInk, type Sheet, sheetNames, sheets } from "./sheets";

/** How far two colours are apart, from 1 (the same) to 21 (black and white), as in the WCAG. */
function contrast(one: string, other: string): number {
  const light = (colour: string) => {
    const [red, green, blue] = [1, 3, 5].map((at) => {
      const share = Number.parseInt(colour.slice(at, at + 2), 16) / 255;
      return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05;
  };
  return Math.max(light(one) / light(other), light(other) / light(one));
}

describe("the colours of the map", () => {
  for (const name of sheetNames) {
    const sheet: Sheet = sheets[name];
    it(`can be read on ${name}, from the valley to the summits`, () => {
      for (const tint of sheet.tints) {
        expect(contrast(sheet.ink, tint)).toBeGreaterThan(4.5);
        expect(contrast(levelInk(sheet), tint)).toBeGreaterThan(2.9);
        // The route is a thick line with a rim around it.
        expect(Math.max(contrast(sheet.route, tint), contrast(sheet.route, sheet.casing))).toBeGreaterThan(3);
      }
      expect(contrast(sheet.ridgeInk, sheet.ridge)).toBeGreaterThan(7);
      expect(contrast(sheet.ridgeQuiet, sheet.ridge)).toBeGreaterThan(4.5);
    });
  }
});
