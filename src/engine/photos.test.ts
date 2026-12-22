import { describe, expect, it } from "vitest";
import { exifBlock, type Stamp } from "../../e2e/files";
import { nothing, readShot } from "./exif";
import { projection } from "./geo";
import { guessZone, spot } from "./photos";
import { momentAt, prepare, type Route } from "./route";
import { sampleMiddle, sampleTrack } from "./sample";

/** The smallest file that looks like a JPEG and carries this stamp. */
const jpeg = (stamp: Stamp, little = true) => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, ...exifBlock(stamp, little), 0xff, 0xda, 0, 2, 0xff, 0xd9]);

describe("what a photo says about itself", () => {
  it("reads position, time and time zone, in both byte orders", () => {
    for (const little of [true, false]) {
      const shot = readShot(jpeg({ taken: "2025:06:14 20:15:30", zone: "+02:00", lat: -33.8568, lon: 151.2153 }, little));
      expect(shot.lat).toBeCloseTo(-33.8568, 4);
      expect(shot.lon).toBeCloseTo(151.2153, 4);
      expect(shot.local).toBe(Date.UTC(2025, 5, 14, 20, 15, 30) / 1000);
      expect(shot.utc).toBe(Date.UTC(2025, 5, 14, 18, 15, 30) / 1000);
    }
  });

  it("finds the fields in HEIC, PNG and WebP, where they lie in a box", () => {
    const inside = jpeg({ taken: "2025:06:14 20:15:30" }).subarray(18);
    const heic = Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 1, 2, 3, 4, 0, 0, 0, 6, 0x45, 0x78, 0x69, 0x66, 0, 0, ...inside]);
    expect(readShot(heic).local).toBe(Date.UTC(2025, 5, 14, 20, 15, 30) / 1000);
    expect(readShot(heic).utc).toBeNull();
  });

  it("treats damaged and empty files as photos that say nothing", () => {
    expect(readShot(new Uint8Array(0))).toEqual(nothing);
    expect(readShot(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, 40, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2a, 0, 255, 255, 255, 127]))).toEqual(nothing);
    const cutOff = jpeg({ taken: "2025:06:14 20:15:30", lat: 47, lon: 8 }).subarray(0, 60);
    expect(readShot(cutOff)).toEqual(nothing);
    // Some phones write 0, 0 when they do not know where they are.
    expect(readShot(jpeg({ lat: 0, lon: 0 })).lat).toBeNull();
  });
});

describe("where a photo belongs", () => {
  const map = projection(sampleMiddle);
  const { route } = prepare(sampleTrack(), map) as { route: Route };
  const moment = (metres: number) => {
    const { x, y, t } = momentAt(route, metres);
    return { ...map.globe(x, y), utc: (route.clock?.[0] ?? 0) + (t ?? 0) };
  };

  it("is found by its position", () => {
    const { lat, lon } = moment(6000);
    const found = spot({ local: null, utc: null, lat, lon }, route, map.flat, 0);
    expect(found?.how).toBe("place");
    expect(found?.metres).toBeCloseTo(6000, -1);
  });

  it("is found by its time when the position is missing or far away", () => {
    const { utc } = moment(9000);
    expect(spot({ local: null, utc, lat: null, lon: null }, route, map.flat, 0)?.metres).toBeCloseTo(9000, -1);
    expect(spot({ local: null, utc, lat: 10, lon: 10 }, route, map.flat, 0)?.how).toBe("time");
    expect(spot({ local: null, utc: utc + 86_400, lat: null, lon: null }, route, map.flat, 0)).toBeNull();
    expect(spot(nothing, route, map.flat, 0)).toBeNull();
  });

  it("belongs to the right one of two visits to the same place", () => {
    // Out and back on the same path: the position alone would fit twice.
    const count = 201;
    const out = (at: number) => (at <= 100 ? at : 200 - at) * 20;
    const x = Float64Array.from({ length: count }, (_, at) => out(at));
    const line = { ...route, count, x, y: new Float64Array(count), d: Float64Array.from({ length: count }, (_, at) => at * 20), t: Float64Array.from({ length: count }, (_, at) => at * 10), clock: Float64Array.from({ length: count }, (_, at) => 1000 + at * 10), length: 4000, duration: 2000, starts: [0], z: null, slope: null, heart: null, speed: null } as Route;
    const flat = () => [600, 0] as const;
    expect(spot({ local: null, utc: 1000 + 300, lat: 1, lon: 1 }, line, flat, 0)?.metres).toBeCloseTo(600, -1);
    expect(spot({ local: null, utc: 1000 + 1700, lat: 1, lon: 1 }, line, flat, 0)?.metres).toBeCloseTo(3400, -1);
  });

  it("is found by its time on a way that is walked backwards", () => {
    const { route: back } = prepare(sampleTrack(), map, { reverse: true }) as { route: Route };
    for (const metres of [0, 4000, 9000, route.length]) {
      const shot = { local: null, utc: moment(metres).utc, lat: null, lon: null };
      expect(spot(shot, back, map.flat, 0)?.metres).toBeCloseTo(route.length - metres, -1);
    }
    expect(spot({ local: null, utc: moment(0).utc - 60, lat: null, lon: null }, back, map.flat, 0)?.metres).toBe(back.length);
  });

  it("is found with a camera that knows its own time but no time zone", () => {
    const shots = [3000, 6000, 12_000].map((metres) => ({ local: moment(metres).utc - 2 * 3600, utc: null, lat: null, lon: null }));
    const zone = guessZone(shots, route, sampleMiddle.lon);
    expect(zone).toBe(-7200);
    expect(spot(shots[1], route, map.flat, zone)?.metres).toBeCloseTo(6000, -1);
  });
});
