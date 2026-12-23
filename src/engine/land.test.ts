import { describe, expect, it } from "vitest";
import { cut, estimate, type Grid, heightAt, rings, spacing } from "./land";
import { projection } from "./geo";
import { metresPerFoot } from "./numbers";
import { prepare, type Route } from "./route";
import { sampleMiddle, sampleTrack } from "./sample";

/** A cone in the middle of a small square of land. */
const cone = (size = 41): Grid => {
  const heights = new Float32Array(size * size);
  const middle = (size - 1) / 2;
  for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) heights[j * size + i] = 100 - Math.hypot(i - middle, j - middle) * 5;
  return { size, x: 0, y: 0, cell: 10, heights };
};

describe("contour lines", () => {
  it("run at the height they stand for", () => {
    const grid = cone();
    const lines = rings(grid, 50);
    expect(lines).toHaveLength(1);
    for (let at = 0; at < lines[0].length; at += 2) expect(heightAt(grid, lines[0][at], lines[0][at + 1])).toBeCloseTo(50, 0);
    // A circle of ten cells of ten metres.
    const radius = Math.hypot(lines[0][0] - 200, lines[0][1] - 200);
    expect(radius).toBeCloseTo(100, 0);
  });

  it("are closed, also where the land goes on beyond the edge", () => {
    const lines = rings(cone(), 20);
    for (const line of lines) {
      const last = line.length - 2;
      const gap = Math.hypot(line[0] - line[last], line[1] - line[last + 1]);
      expect(gap).toBeLessThan(25);
    }
  });

  it("lie at round heights, neither a handful nor a hundred", () => {
    for (const range of [8, 60, 300, 900, 2400, 6000]) {
      const step = spacing(range);
      expect(range / step).toBeGreaterThan(3);
      expect(range / step).toBeLessThan(45);
      expect(Number((step * 10 ** (2 - Math.floor(Math.log10(step)))).toFixed(6)) % 50).toBe(0);
    }
  });

  it("lie at round feet on a map that is read in feet", () => {
    const { plates, labels, step } = cut(cone(161), null, undefined, metresPerFoot);
    const whole = (value: number) => expect(Math.abs(value - Math.round(value))).toBeLessThan(0.001);
    const apart = step / metresPerFoot;
    whole(apart);
    for (const { height } of plates) whole(height / metresPerFoot / apart);
    expect(labels.length).toBeGreaterThan(0);
    for (const { written, height } of labels) {
      expect(Number(written)).toBeCloseTo(height / metresPerFoot, 1);
      whole(Number(written) / (apart * 5));
    }
    // In metres the same hill has round metres on its lines.
    for (const { written, height } of cut(cone(161)).labels) expect(Number(written)).toBe(height);
  });

  it("become plates that lie on each other from the valley to the summit", () => {
    const land = cut(cone(), null, 10);
    expect(land.plates.map((plate) => plate.height)).toEqual([...land.plates.map((plate) => plate.height)].sort((a, b) => a - b));
    expect(land.plates.length).toBeGreaterThan(5);
    expect(land.water).toBeNull();
    expect(cut(cone(), 0, 10).water).not.toBeNull();
  });

  it("never run along the end of the grid, which would show as a ruler line", () => {
    const grid = cone();
    const half = (grid.cell * (grid.size - 1)) / 2;
    const land = cut(grid, 5, 10);
    const shapes = [...land.plates.map((plate) => plate.area), land.water?.area].flatMap((area) => [...(area?.parts ?? [])]);
    let far = 0;
    for (const ring of shapes) {
      for (let at = 0; at < ring.length; at += 2) {
        const away = Math.max(Math.abs(ring[at] - half), Math.abs(ring[at + 1] - half)) / half;
        expect(away < 0.9999 || away > 6).toBe(true);
        if (away > 6) far += 1;
      }
    }
    // The slope is cut by the rim, so there was something to carry on.
    expect(far).toBeGreaterThan(20);
    for (const label of land.labels) expect(Math.max(Math.abs(label.x - half), Math.abs(label.y - half))).toBeLessThan(half);
  });
});

describe("the land beside a route", () => {
  const { route } = prepare(sampleTrack(), projection(sampleMiddle)) as { route: Route };
  const known = [{ x: route.x, y: route.y, z: route.z as Float32Array, count: route.count }];

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("agrees with what the device recorded, whatever number it is made from (%i)", (seed) => {
    const grid = estimate(known, seed) as Grid;
    let worst = 0;
    let sum = 0;
    for (let at = 0; at < route.count; at += 5) {
      const away = Math.abs(heightAt(grid, route.x[at], route.y[at]) - (route.z?.[at] ?? 0));
      worst = Math.max(worst, away);
      sum += away;
    }
    const climb = (route.high ?? 0) - (route.low ?? 0);
    expect(sum / (route.count / 5)).toBeLessThan(climb * 0.04);
    expect(worst).toBeLessThan(climb * 0.17);
  });

  it("is the same wherever the route lies on the map, because that would say where its hidden ends are", () => {
    const moved = [{ ...known[0], x: route.x.map((x) => x + 5000), y: route.y.map((y) => y - 3200) }];
    const here = estimate(known, 7) as Grid;
    const there = estimate(moved, 7) as Grid;
    expect(there.x - here.x).toBeCloseTo(5000, 6);
    expect(there.y - here.y).toBeCloseTo(-3200, 6);
    expect(Math.max(...here.heights.map((height, at) => Math.abs(height - there.heights[at])))).toBeLessThan(0.05);
  });

  it("is the same every time, and another one with another number", () => {
    const one = estimate(known, 7) as Grid;
    const same = estimate(known, 7) as Grid;
    const other = estimate(known, 8) as Grid;
    expect([...one.heights.subarray(0, 500)]).toEqual([...same.heights.subarray(0, 500)]);
    expect(one.heights.some((height, at) => Math.abs(height - other.heights[at]) > 1)).toBe(true);
  });

  it("does not turn a walk along the beach into mountains", () => {
    const count = 200;
    const beach = { x: Float64Array.from({ length: count }, (_, at) => at * 50), y: new Float64Array(count), z: Float32Array.from({ length: count }, (_, at) => 2 + (at % 2)), count };
    const { heights } = estimate([beach], 3) as Grid;
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    for (const height of heights) {
      low = Math.min(low, height);
      high = Math.max(high, height);
    }
    expect(high - low).toBeLessThan(20);
    expect(low).toBeGreaterThan(-5);
  });

  it("has nothing to work with when no height is known", () => {
    expect(estimate([], 1)).toBeNull();
  });
});
