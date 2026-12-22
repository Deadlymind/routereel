import { describe, expect, it } from "vitest";
import { converter, inksOf, measures, scaleOf } from "./colour";
import { projection } from "./geo";
import { prepare, type Route } from "./route";
import { sampleMiddle, sampleTrack } from "./sample";

const { route } = prepare(sampleTrack(), projection(sampleMiddle)) as { route: Route };

describe("the colours of the line", () => {
  for (const measure of measures) {
    for (const units of ["km", "mi"] as const) {
      it(`uses all five steps for ${measure} in ${units}, and they add up to the whole way`, () => {
        const scale = scaleOf(route, measure, { dark: false, units, tempo: "pace" });
        if (!scale) throw new Error("No scale");
        expect([...scale.limits]).toEqual([...scale.limits].sort((a, b) => a - b));
        expect(new Set(scale.limits).size).toBe(4);
        expect(scale.colours).toEqual(inksOf(measure, false));
        for (const metres of scale.metres) expect(metres).toBeGreaterThan(0);
        expect(scale.metres.reduce((sum, metres) => sum + metres, 0)).toBeCloseTo(route.length, 3);
      });
    }
  }

  it("is not offered for something that was not recorded", () => {
    expect(scaleOf({ ...route, heart: null }, "heart", { dark: false, units: "km", tempo: "pace" })).toBeNull();
  });

  it("changes between speed and pace without losing anything", () => {
    for (const units of ["km", "mi"] as const) {
      for (const tempo of ["pace", "speed"] as const) {
        const { show, store } = converter("speed", units, tempo);
        expect(store(show(2.7))).toBeCloseTo(2.7, 9);
      }
    }
    // 10 km/h are six minutes for a kilometre.
    expect(converter("speed", "km", "pace").show(10 / 3.6)).toBeCloseTo(6, 9);
  });

  it("does not flicker between two colours like a barcode", () => {
    const scale = scaleOf(route, "slope", { dark: false, units: "km", tempo: "pace" });
    if (!scale) throw new Error("No scale");
    let changes = 0;
    for (let at = 1; at < route.count; at += 1) if (scale.steps[at] !== scale.steps[at - 1]) changes += 1;
    expect(changes).toBeLessThan(90);
  });
});
