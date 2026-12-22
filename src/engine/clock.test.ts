import { describe, expect, it } from "vitest";
import { clockOf } from "./clock";
import { projection } from "./geo";
import { prepare, type Route } from "./route";
import { sampleMiddle, sampleTrack } from "./sample";

const { route } = prepare(sampleTrack(), projection(sampleMiddle)) as { route: Route };

describe("the clock of the film", () => {
  for (const rhythm of ["even", "real"] as const) {
    it(`walks the whole way without going back (${rhythm})`, () => {
      const clock = clockOf(route, 20, rhythm, [{ metres: 5000, hold: 2 }]);
      expect(clock.total).toBe(22);
      let before = -1;
      for (let at = 0; at <= clock.total; at += 1 / 60) {
        const { metres } = clock.at(at);
        expect(metres).toBeGreaterThanOrEqual(before - 1e-6);
        before = metres;
      }
      expect(clock.at(0).metres).toBe(0);
      expect(clock.at(clock.total).metres).toBeCloseTo(route.length, 3);
    });
  }

  it("never jumps, not even next to a photo", () => {
    const clock = clockOf(route, 10, "even", [{ metres: 5000, hold: 2 }, { metres: 5000, hold: 1 }, { metres: 9000, hold: 2 }]);
    const most = (route.length / 10) * 1.6 * (1 / 60);
    for (let at = 1 / 60; at <= clock.total; at += 1 / 60) expect(clock.at(at).metres - clock.at(at - 1 / 60).metres).toBeLessThan(most);
  });

  it("stands still in front of a photo for the time that was asked for", () => {
    const clock = clockOf(route, 12, "even", [{ metres: 6000, hold: 3 }]);
    let shown = 0;
    for (let at = 0; at < clock.total; at += 0.01) {
      const { pause, metres } = clock.at(at);
      if (!pause) continue;
      shown += 0.01;
      expect(pause.index).toBe(0);
      expect(metres).toBeCloseTo(6000, 0);
    }
    expect(shown).toBeGreaterThan(2);
    expect(shown).toBeLessThan(3.4);
  });

  it("finds the second at which the marker is at a place", () => {
    for (const rhythm of ["even", "real"] as const) {
      const clock = clockOf(route, 20, rhythm, [{ metres: 5000, hold: 2 }]);
      for (const metres of [0, 10, 2500, 5000, 5001, 12_000, route.length]) expect(clock.at(clock.when(metres)).metres).toBeCloseTo(metres, 0);
    }
  });

  it("shows the whole route at the beginning and at the end, and is close in between", () => {
    const clock = clockOf(route, 20, "even");
    expect(clock.at(0).close).toBe(0);
    expect(clock.at(10).close).toBe(1);
    expect(clock.at(clock.total).close).toBe(0);
    expect(clock.at(clock.total).finish).toBe(1);
  });

  it("works for the shortest film with many photos", () => {
    const pauses = Array.from({ length: 24 }, (_, at) => ({ metres: (route.length * at) / 23, hold: 0.5 }));
    const clock = clockOf(route, 3, "real", pauses);
    expect(clock.total).toBe(15);
    let before = 0;
    for (let at = 0; at <= clock.total; at += 0.02) {
      const { metres } = clock.at(at);
      expect(Number.isFinite(metres)).toBe(true);
      expect(metres).toBeGreaterThanOrEqual(before - 1e-6);
      before = metres;
    }
  });
});
