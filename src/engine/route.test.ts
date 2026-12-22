import { describe, expect, it } from "vitest";
import { projection } from "./geo";
import { climbed, endsOf, isHidden, metresOf, momentAt, nearby, nearest, outside, pointAt, prepare, traceOf, zonesFor } from "./route";
import { sampleMiddle, sampleTrack } from "./sample";
import { type Track, TrackBuilder } from "./track";

const flat = projection({ lat: 0, lon: 0 });
const build = (points: readonly [lat: number, lon: number, ele?: number, time?: number][]): Track => {
  const track = new TrackBuilder("Test");
  for (const point of points) track.add(...point);
  const built = track.build();
  if (!built) throw new Error("No track");
  return built;
};
const routeOf = (track: Track, options = {}) => {
  const { route } = prepare(track, flat, options);
  if (!route) throw new Error("No route");
  return route;
};
/** A straight line to the east with one point every hundred metres. */
const straight = (count: number) => build(Array.from({ length: count }, (_, at) => [0, (at * 100) / 111_195, 100 + at, at * 60]));

describe("measuring", () => {
  it("adds up the way and never goes back", () => {
    const route = routeOf(sampleTrack());
    for (let at = 1; at < route.count; at += 1) expect(route.d[at]).toBeGreaterThanOrEqual(route.d[at - 1]);
    expect(route.d[route.count - 1]).toBe(route.length);
  });

  it("has no route for a track that goes nowhere", () => {
    expect(prepare(build([[0, 7], [0, 7]]), flat).route).toBeNull();
  });

  it("does not take the jitter of a device for a mountain", () => {
    // The old sum counted every wobble: here it would have been 5,000 metres.
    const track = build(Array.from({ length: 10_001 }, (_, at) => [0, at / 10_000, at % 2]));
    const route = routeOf(track);
    expect(route.ascent).toBe(0);
    expect(route.length).toBeCloseTo(111195, 0);
    const { points } = traceOf(route);
    expect(points.length).toBeLessThanOrEqual(3700);
    expect(points[points.length - 1]).toBe(route.count - 1);
  });

  it("draws a watch that lay on a table for a whole day", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 - 0.5;
    };
    const { points } = traceOf(routeOf(build(Array.from({ length: 150_000 }, () => [random() / 2000, random() / 2000]))));
    expect(points.length).toBeLessThanOrEqual(3600);
    expect(points[points.length - 1]).toBe(149_999);
  });

  it("counts a real climb once, whatever wobbles on top of it", () => {
    expect(climbed([0, 40, 38.5, 100, 99, 160])).toBe(160);
    expect(climbed([100, 50, 0])).toBe(0);
    expect(climbed([0, 50, 0, 50])).toBe(100);
    // Two pieces of a recording: the jump between them is not climbed.
    expect(climbed([0, 10, 500, 520], [0, 2])).toBe(30);
  });

  it("keeps the profile when a single height is missing, and drops it when most are", () => {
    // One missing height used to remove the whole profile.
    const some = routeOf(build([[0, 0, -15], [0, 0.01], [0, 0.02, 25]]));
    expect(some.z?.[1]).toBeGreaterThan(-15);
    expect(some.z?.[1]).toBeLessThan(25);
    expect(routeOf(build([[0, 0, -15], [0, 1]])).z).toBeNull();
    expect(routeOf(build([[0, 0, -15], [0, 1, 0]])).ascent).toBe(15);
  });

  it("walks backwards on request: what was climbed is now descended", () => {
    const track = build([[0, 0, 100], [0, 0.01, 200], [0, 0.02, 260]]);
    expect(routeOf(track).ascent).toBe(160);
    const back = routeOf(track, { reverse: true });
    expect(back.ascent).toBe(0);
    expect(back.x[0]).toBeGreaterThan(back.x[2]);
    expect(back.length).toBeCloseTo(routeOf(track).length, 6);
  });
});

describe("private start and finish", () => {
  const track = sampleTrack();
  const map = projection(sampleMiddle);
  const ends = endsOf(track, map);

  it("covers everything within the radius, but not around the middle", () => {
    for (const chance of [0, 0.13, 0.42, 0.77, 0.99]) {
      for (const radius of [50, 200, 2000]) {
        zonesFor(ends, radius, chance).forEach((zone, index) => {
          const away = Math.hypot(zone.x - ends[index][0], zone.y - ends[index][1]);
          expect(away + radius).toBeLessThanOrEqual(zone.radius + 1e-6);
          expect(away).toBeGreaterThan(radius * 0.1);
        });
      }
    }
    expect(zonesFor(ends, 0, 0.5)).toEqual([]);
  });

  it("leaves no point, and nothing between two points, inside a circle", () => {
    for (const radius of [60, 200, 750]) {
      const zones = zonesFor(ends, radius, 0.3);
      const { route, hidden, whole } = prepare(track, map, { zones });
      if (!route) throw new Error("Nothing left");
      const fresh = new Set(route.starts);
      for (let at = 0; at < route.count; at += 1) {
        for (const zone of zones) expect(Math.hypot(route.x[at] - zone.x, route.y[at] - zone.y)).toBeGreaterThan(zone.radius - 0.01);
        if (!at || fresh.has(at)) continue;
        for (const share of [0.25, 0.5, 0.75]) expect(isHidden(zones.map((zone) => ({ ...zone, radius: zone.radius - 0.05 })), route.x[at - 1] + (route.x[at] - route.x[at - 1]) * share, route.y[at - 1] + (route.y[at] - route.y[at - 1]) * share)).toBe(false);
      }
      const kept = hidden.reduce((sum, [from, to]) => sum + to - from, 0);
      expect(kept + route.length).toBeCloseTo(whole, 3);
      expect(kept).toBeGreaterThan(radius);
    }
  });

  it("cuts a place out every time the way passes it, not only at the ends", () => {
    // Out and back past the front door: 0, 1000, and home again through the middle.
    const loop = build(Array.from({ length: 61 }, (_, at) => [0, (Math.sin((at / 60) * Math.PI * 2) * 1000) / 111_195, 0, at * 30]));
    const zones = zonesFor(endsOf(loop, flat), 150, 0.2);
    const { route, hidden } = prepare(loop, flat, { zones });
    expect(hidden).toHaveLength(3);
    expect(route?.starts).toHaveLength(2);
  });

  it("says so when nothing is left, instead of showing everything", () => {
    const { route } = prepare(straight(5), flat, { zones: zonesFor(endsOf(straight(5), flat), 1000, 0.4) });
    expect(route).toBeNull();
  });

  it("does not give away the time or the height of what is hidden", () => {
    const long = straight(101);
    const { route } = prepare(long, flat, { zones: zonesFor(endsOf(long, flat), 500, 0) });
    expect(route?.d[0]).toBe(0);
    expect(route?.t?.[0]).toBe(0);
    expect(route?.low).toBeGreaterThan(104);
  });

  it("finds where a line leaves a circle", () => {
    expect(outside(-10, 0, 10, 0, [{ x: 0, y: 0, radius: 5 }])).toEqual([[0, 0.25], [0.75, 1]]);
    expect(outside(-1, 0, 1, 0, [{ x: 0, y: 0, radius: 5 }])).toEqual([]);
    expect(outside(-10, 6, 10, 6, [{ x: 0, y: 0, radius: 5 }])).toEqual([[0, 1]]);
    expect(outside(0, 0, 0, 0, [{ x: 0, y: 0, radius: 5 }])).toEqual([]);
  });
});

describe("places on the way", () => {
  const route = routeOf(straight(101));

  it("reads the moment between two points", () => {
    const now = momentAt(route, 250);
    expect(now.x - route.x[0]).toBeCloseTo(250, 0);
    expect(now.t).toBeCloseTo(150, 0);
    expect(now.speed).toBeCloseTo(100 / 60, 1);
    expect(momentAt(route, -5).d).toBe(0);
    expect(momentAt(route, 1e9).d).toBe(route.length);
  });

  it("keeps a photo at its place when the way is turned round or cut", () => {
    const point = pointAt(route, 4210);
    expect(point).toBeCloseTo(42.1, 2);
    const back = routeOf(straight(101), { reverse: true });
    expect(metresOf(back, point)).toBeCloseTo(route.length - 4210, 1);
    const { route: cut } = prepare(straight(101), flat, { zones: zonesFor(endsOf(straight(101), flat), 500, 0) });
    if (!cut) throw new Error("Nothing left");
    const there = metresOf(cut, point);
    expect(there).not.toBeNull();
    expect(momentAt(cut, there ?? 0).x).toBeCloseTo(momentAt(route, 4210).x, 1);
    // A place in the hidden part has no metres any more.
    expect(metresOf(cut, 1)).toBeNull();
  });

  it("finds the nearest place on the line, not the nearest point", () => {
    const found = nearest(route, route.x[0] + 1234, 40);
    expect(found.metres).toBeCloseTo(1234, 0);
    expect(found.away).toBeCloseTo(40, 0);
  });

  it("keeps the names that stand next to the way when a file is full of them", () => {
    const places = Array.from({ length: 900 }, (_, index) => ({ x: route.x[index % 101], y: (index * 137) % 9000, index }));
    const shown = nearby(route, places, 60);
    expect(shown).toHaveLength(60);
    const farthest = Math.max(...shown.map(({ y }) => y));
    expect(places.filter(({ y }) => y < farthest).every((place) => shown.includes(place))).toBe(true);
    // In the order of the file, and all of them when there are few.
    expect(shown.map(({ index }) => index)).toEqual([...shown.map(({ index }) => index)].sort((a, b) => a - b));
    expect(nearby(route, places.slice(0, 60), 60)).toHaveLength(60);
  });
});
