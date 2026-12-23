import { describe, expect, it } from "vitest";
import { type Box, onScreen } from "./camera";
import { drawFrame, drawMap, prepareFrame } from "./draw-frame";
import { drawPoster, planPoster, rowOf } from "./draw-poster";
import { projection } from "./geo";
import { writeGpx } from "./gpx";
import { cut, type Land } from "./land";
import { readFile } from "./read";
import { endsOf, metresOf, momentAt, prepare, type Route, zonesFor } from "./route";
import { lakeLevel, sampleMiddle, samplePhotoPoints, sampleStops, sampleTrack } from "./sample";
import { sampleGrid } from "./sample-land";
import { ground, makeScene, signsFor, spotOn, startLook } from "./scene";
import { type Outline, type Surface, place } from "./surface";
import { SvgSurface } from "./svg";
import type { Stop } from "./track";
import { wordsFor } from "./words";

const map = projection(sampleMiddle);
const track = sampleTrack();
const zones = zonesFor(endsOf(track, map), 300, 0.4);
const { route } = prepare(track, map, { zones }) as { route: Route };
const words = wordsFor("en", "km", "pace");
const measure: Surface["measure"] = (text, size) => text.length * size * 0.55;
const poster = (title: string, width = 1000, height = 1414) => {
  const scene = makeScene({ route, land: null, look: { ...startLook, camera: "whole" }, title, note: "A <b>note</b>", words });
  const surface = new SvgSurface(width, height, { family: `"National Park"`, measure, title });
  const plan = planPoster(surface, scene);
  return { scene, plan, surface };
};

describe("the poster", () => {
  it("is a well-formed document, whatever the title says", () => {
    // The seventh character of ASCII rings a bell and breaks an XML file.
    const { scene, plan, surface } = poster(`<script>alert("1 & 2")</script>${String.fromCharCode(7)}`);
    drawPoster(surface, { scene, plan });
    const text = surface.document();
    expect(text.startsWith("<svg ")).toBe(true);
    expect(text.endsWith("</svg>")).toBe(true);
    expect(text).not.toContain("<script");
    expect(text).not.toContain(String.fromCharCode(7));
    expect(text).not.toContain("<b>");
    expect(text).not.toContain("NaN");
    expect(text).toContain("&lt;script&gt;");
    const open = text.match(/<(svg|g|text|title|clipPath)[ >]/g)?.length;
    const close = text.match(/<\/(svg|g|text|title|clipPath)>/g)?.length;
    expect(open).toBe(close);
  });

  it("never draws a line into the hidden part", () => {
    const { scene, plan, surface } = poster("Tour");
    const drawn: [number, number][] = [];
    const colour = scene.sheet.route;
    const spy = Object.assign(Object.create(Object.getPrototypeOf(surface)), surface, {
      stroke(shape: Outline, matrix: Parameters<Surface["stroke"]>[1], pen: Parameters<Surface["stroke"]>[2]) {
        if (pen.colour !== colour) return;
        for (const line of shape.parts) for (let at = 0; at < line.length; at += 2) drawn.push(place(matrix, line[at], line[at + 1]));
      },
    }) as Surface;
    drawPoster(spy, { scene, plan });
    expect(drawn.length).toBeGreaterThan(50);
    for (const zone of zones) {
      const [x, y] = onScreen(plan.whole, { x: zone.x, y: zone.y, z: scene.pose.base });
      // Seen at an angle, a circle on the ground is lower than it is wide.
      const tall = Math.cos(scene.pose.tilt);
      const inside = drawn.filter(([px, py]) => Math.hypot((px - x) / plan.whole.scale, (py - y) / (plan.whole.scale * tall)) < zone.radius * 0.9);
      expect(inside.filter(([, py]) => Math.abs(py - y) < zone.radius * plan.whole.scale * tall)).toHaveLength(0);
    }
  });

  it("finds room for the route in every shape", () => {
    for (const [width, height] of [[1000, 1414], [1414, 1000], [1000, 1000]]) {
      const { scene, plan } = poster("A rather long name for a rather short walk", width, height);
      for (let at = 0; at < scene.trace.count; at += 1) {
        const [x, y] = onScreen(plan.whole, { x: scene.trace.x[at], y: scene.trace.y[at], z: scene.trace.z[at] });
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(width);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(height);
      }
    }
  });
});

describe("numbers on the poster", () => {
  const surface = new SvgSurface(1000, 1414, { family: "x", measure, title: "" });
  const total = (value: string, unit: string, label: string) => ({ reading: { value, unit }, label });
  const all = [total("16.6", "km", "Distance"), total("1,239", "m", "Ascent"), total("2,176", "m", "High point"), total("10:24", "min/km", "Durchschnittliches Tempo"), total("2:52:43", "", "Time"), total("144", "bpm", "Average heart rate")];
  const long = ({ reading: { value, unit } }: (typeof all)[number], share: number) => (measure(value, 58, 760) + (unit ? 9 + measure(unit, 29, 600) : 0)) * share;

  it("stand apart, in one size, between the margins", () => {
    for (const room of [860, 640, 380]) {
      for (let count = 1; count <= 6; count += 1) {
        const columns = count > 4 ? 3 : count;
        const totals = all.slice(0, count);
        const { share, at } = rowOf(surface, totals, columns, room, 1);
        expect(share).toBeGreaterThan(0.3);
        expect(share).toBeLessThanOrEqual(1);
        totals.forEach((one, index) => {
          const end = at[index] + long(one, share);
          expect(end).toBeLessThanOrEqual(room + 0.01);
          if (index + 1 < count && (index + 1) % columns) expect(at[index + 1] - end).toBeGreaterThan(20);
        });
      }
    }
  });
});

it("carries a scale bar of a round length, in metres and in feet", () => {
  const land = cut(sampleGrid(), lakeLevel, 40);
  for (const [units, wanted] of [["km", "1 km"], ["mi", "2,000 ft"]] as const) {
    const scene = makeScene({ route, land, look: { ...startLook, camera: "whole" }, words: wordsFor("en", units, "pace") });
    const surface = new SvgSurface(2480, 3508, { family: "x", measure, title: "" });
    const { bar, whole, layout } = planPoster(surface, scene);
    expect(bar?.text).toBe(wanted);
    // Long enough to measure with, and not across the whole map.
    expect(((bar?.metres ?? 0) * whole.scale) / layout.unit).toBeGreaterThan(80);
    expect(((bar?.metres ?? 0) * whole.scale) / layout.unit).toBeLessThanOrEqual(210);
  }
});

describe("names of places", () => {
  const land = cut(sampleGrid(), lakeLevel, 40);
  const signs = signsFor(sampleStops(), map.flat, route, land, true);
  const prints = samplePhotoPoints.map((point) => {
    const metres = metresOf(route, point) ?? 0;
    return { ...spotOn(route, land, metres), metres, photo: { width: 96, height: 72, address: "data:," }, caption: "", hold: 2 };
  });
  /** Draws and notes where names and photos came to lie. */
  function drawn(width: number, height: number, draw: (surface: Surface) => void, wanted = (text: string) => signs.some((sign) => sign.name === text)) {
    const names: (Box & { name: string; alpha: number })[] = [];
    const photos: Box[] = [];
    const surface = new SvgSurface(width, height, { family: "x", measure, title: "" });
    const spy = Object.assign(Object.create(Object.getPrototypeOf(surface)), surface, {
      text(name: string, x: number, y: number, { size, weight, align = "left", alpha = 1 }: Parameters<Surface["text"]>[3]) {
        if (!wanted(name)) return;
        const wide = measure(name, size, weight);
        names.push({ name, alpha, x: align === "left" ? x : align === "right" ? x - wide : x - wide / 2, y: y - size * 0.8, width: wide, height: size * 0.95 });
      },
      photo(_: unknown, x: number, y: number, wide: number, tall: number) {
        photos.push({ x, y, width: wide, height: tall });
      },
    }) as Surface;
    draw(spy);
    return { names, photos };
  }
  const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  it("never state a height that was only guessed", () => {
    const { x, y, z } = momentAt(route, 6000);
    const stop = (east: number, more: { ele?: number } = {}): Stop => ({ ...map.globe(x + east, y), name: "Top", kind: "summit", ...more });
    const height = (one: Stop, under: Land | null = land) => signsFor([one], map.flat, route, under)[0].height;
    // From the file, or from the recording when somebody stood there, or not at all.
    expect(height(stop(900, { ele: 2502 }))).toBe(2502);
    expect(height(stop(3))).toBeCloseTo(z, -1);
    expect(height(stop(900))).toBeNull();
    expect(height({ ...stop(3), kind: "hut" })).toBeNull();
    expect(height(stop(3), null)).toBeCloseTo(z, -1);
    // The land of the sample is no guess.
    expect(signsFor([stop(900)], map.flat, route, land, true)[0].height).toBeCloseTo(ground(land, x + 900, y, 0), 3);
  });

  it("lie neither under a photo nor half outside the picture", () => {
    for (const [width, height, as] of [[1920, 1080, "film"], [1080, 1080, "film"], [1080, 1350, "film"], [1080, 1920, "film"], [2480, 3508, "poster"], [3508, 2480, "poster"]] as const) {
      const scene = makeScene({ route, land, look: { ...startLook, camera: "whole" }, signs, prints, title: "The ridge loop", note: "Trail run", words });
      const { names, photos } = drawn(width, height, (surface) => {
        if (as === "poster") drawPoster(surface, { scene, plan: planPoster(surface, scene) });
        else drawFrame(surface, { scene, tick: { metres: route.length, pause: null, close: 0, finish: 1, begin: 1 }, prepared: prepareFrame(surface, scene) });
      });
      expect(photos).toHaveLength(3);
      expect(names.length).toBeGreaterThan(4);
      for (const name of names) {
        expect([name.name, photos.filter((photo) => overlap(name, photo)).length]).toEqual([name.name, 0]);
        expect(name.alpha).toBeGreaterThan(0.99);
      }
    }
  });

  it("leave the names of a race alone, and so do the photos", () => {
    const rival = { route: prepare(sampleTrack("dog"), map, { zones }).route as Route, names: ["You", "The shepherd's dog"] as const };
    for (const [width, height] of [[2480, 3508], [3508, 2480], [1000, 1000]]) {
      for (const colour of ["plain", "slope"] as const) {
        const scene = makeScene({ route, rival, land, look: { ...startLook, camera: "whole", colour }, signs, prints, title: "The ridge loop", words });
        const seen = drawn(width, height, (surface) => drawPoster(surface, { scene, plan: planPoster(surface, scene) }), () => true);
        const runners = seen.names.filter(({ name }) => /^(You|The shepherd's dog) {2}\d:\d\d:\d\d$/.test(name));
        expect(runners).toHaveLength(2);
        const others = [...seen.photos, ...seen.names.filter((one) => !runners.includes(one))];
        for (const runner of runners) expect(others.filter((one) => overlap(runner, one))).toEqual([]);
        // Numbers with four digits stand on the contour lines.
        const legend = seen.names.filter(({ name }) => name === "Slope" || name === "%" || /^-?\d{1,2}$/.test(name));
        expect(legend.length > 4).toBe(colour === "slope");
        for (const one of legend) expect(seen.photos.filter((photo) => overlap(one, photo))).toEqual([]);
      }
    }
  });

  it("are gone before the edge cuts them", () => {
    const scene = makeScene({ route, land, look: { ...startLook, camera: "follow", zoom: 3 }, signs, words });
    const paintLand = () => undefined;
    let seen = 0;
    for (let share = 0; share <= 1; share += 0.01) {
      const { names } = drawn(1080, 1350, (surface) => drawMap(surface, { scene, tick: { metres: route.length * share, pause: null, close: 1, finish: 0, begin: 1 }, prepared: prepareFrame(surface, scene), paintLand }));
      for (const { x, y, width, height, alpha } of names) {
        seen += 1;
        if (alpha > 0.05) expect(Math.min(x, y, 1080 - x - width, 1350 - y - height)).toBeGreaterThan(0);
      }
    }
    expect(seen).toBeGreaterThan(50);
  });
});

describe("the saved route", () => {
  it("can be opened again and holds nothing of the hidden part", async () => {
    const text = writeGpx(route, map, `Up & over${String.fromCharCode(7)}`);
    const file = await readFile(new Blob([text]));
    const [again] = file.tracks;
    expect(again.name).toBe("Up & over");
    for (let at = 0; at < again.lat.length; at += 1) {
      const [x, y] = map.flat(again.lat[at], again.lon[at]);
      for (const zone of zones) expect(Math.hypot(x - zone.x, y - zone.y)).toBeGreaterThan(zone.radius - 0.1);
    }
    const { route: same } = prepare(again, map) as { route: Route };
    expect(same.length).toBeCloseTo(route.length, -1);
    expect(same.heart).not.toBeNull();
    expect(same.duration).toBeCloseTo(route.duration ?? 0, -1);
  });

  it("has a clock that runs forwards, also when the way is walked from the other end", () => {
    const back = prepare(track, map, { zones, reverse: true }).route as Route;
    const [there, home] = [route, back].map((one) => [...writeGpx(one, map, "Tour").matchAll(/<time>([^<]+)</g)].map(([, time]) => Date.parse(time)));
    expect(home).toHaveLength(there.length);
    expect(home.every((time, at) => !at || time >= home[at - 1])).toBe(true);
    // It begins and ends when the recording did.
    expect([home[0], home[home.length - 1]]).toEqual([there[0], there[there.length - 1]]);
  });
});
