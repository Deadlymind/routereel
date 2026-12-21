import { it, expect } from "vitest";
import { project, parseRoute, distance, demo } from "./route";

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
