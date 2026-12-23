import { it, expect } from "vitest";
import { project, parseRoute, parseSegments, largestSegment, distance, demo } from "./route";

it("measures a degree at the equator and crosses the antimeridian correctly", () => {
  const a = { lat: 0, lon: 179.5 },
    b = { lat: 0, lon: -179.5 };
  expect(distance(a, b)).toBeCloseTo(111195, 0);
  expect(project([a, b]).east).toBe(1);
});
it("reads GeoJSON lon/lat, preserves elevation and ignores descents", () => {
  const path = project(
    parseRoute(
      '{"type":"LineString","coordinates":[[2,40,21],[2,41,56],[2,42,11]]}',
    ),
  );
  expect(path.climb).toBe(35);
  expect(path.line[1].y).toBe(-1);
  expect(path.elevation).toBe(true);
});
it("rejects invalid positions and maintains increasing cumulative length", () => {
  expect(() =>
    project([
      { lat: 92, lon: 0 },
      { lat: 90, lon: 3 },
    ]),
  ).toThrow();
  expect(() =>
    project([
      { lat: 0, lon: 7 },
      { lat: 0, lon: 7 },
    ]),
  ).toThrow();
  const p = project(demo());
  expect(p.line.every((v, i, l) => !i || v.d >= l[i - 1].d)).toBe(true);
});

it("keeps disconnected GeoJSON lines in source order and defaults to the densest one", () => {
  const input = JSON.stringify({
    type: "FeatureCollection",
    features: [{
      type: "Feature",
      geometry: {
        type: "GeometryCollection",
        geometries: [
          { type: "Point", coordinates: [0, 0] },
          { type: "MultiLineString", coordinates: [
            [[-100, 0], [-90, 0]],
            [[179.5, 0, 3], [-179.5, 0, 9], [-179.5, 0, 9]],
            [[0, 0], [0, 1], [0, 2]],
          ] },
        ],
      },
    }],
  });
  const segments = parseSegments(input);
  expect(segments).toHaveLength(3);
  expect(segments[0][0].lon).toBe(-100);
  expect(largestSegment(segments)).toBe(1);
  const selected = parseRoute(input);
  expect(selected).toEqual(segments[1]);
  expect(project(selected).total).toBeCloseTo(111195, 0);
  expect(project(selected).climb).toBe(6);
  expect(project(selected.slice().reverse()).climb).toBe(0);
});

it("reports malformed GeoJSON positions without coercing strings, arrays or null", () => {
  for (const point of [null, "12", {}, [1], [true, 2], [[0], 3], ["1", 2], [1, "2"], [1, 2, "3"]]) {
    const json = JSON.stringify({ type: "LineString", coordinates: [point, [3, 1]] });
    expect(() => parseRoute(json)).toThrow("invalid coordinates");
  }
});

it("rejects overflow without losing ordinary negative elevations or partial tracks", () => {
  const a = { lat: 0, lon: 0, ele: -15 };
  const b = { lat: 0, lon: 1 };
  expect(project([a, b]).elevation).toBe(false);
  expect(project([a, { ...b, ele: 0 }]).climb).toBe(15);
  for (const ele of [1e308, -1e308, Infinity, NaN])
    expect(() => project([a, { ...b, ele }])).toThrow("invalid coordinates");
});

it("bounds long previews while keeping exact distance, ascent and endpoints", () => {
  const points = Array.from({ length: 10001 }, (_, i) => ({
    lat: 0, lon: i / 10000, ele: i % 2,
  }));
  const path = project(points);
  expect(path.line.length).toBeLessThanOrEqual(3201);
  expect(path.line.at(-1)?.d).toBe(path.total);
  expect(path.total).toBeCloseTo(111195, 0);
  // A height that wobbles by one metre is no climb. All these little steps used to add up to 5,000 metres.
  expect(path.climb).toBe(0);
});

it("counts a real climb once, whatever wobbles on top of it", () => {
  const points = Array.from({ length: 1001 }, (_, i) => ({ lat: 0, lon: i / 1000, ele: i / 10 + (i % 2) }));
  // From 0 up to 100, or 100.9 with the last wobble. The little steps alone would add up to 550.
  expect(project(points).climb).toBeCloseTo(100.9, 5);
  // A piece without heights does not join what lies on both sides of it.
  expect(project([{ lat: 0, lon: 0, ele: 10 }, { lat: 0, lon: 1 }, { lat: 0, lon: 2, ele: 500 }]).climb).toBe(0);
});
