import { describe, expect, it } from "vitest";
import { type Box, onScreen } from "./camera";
import { drawFrame, drawMap, type Prepared, prepareBare, prepareFrame, ridgeAt, ridgeLine, ridgeScale } from "./draw-frame";
import { overlap, pinBox } from "./draw-photos";
import { planPoster } from "./draw-poster";
import { nameBox } from "./draw-route";
import { projection } from "./geo";
import { cut } from "./land";
import { metresOf, prepare, type Route } from "./route";
import { lakeLevel, sampleMiddle, samplePhotoPoints, sampleStops, sampleTrack } from "./sample";
import { sampleGrid } from "./sample-land";
import { closer, makeScene, type Scene, signsFor, spotOn, startLook } from "./scene";
import type { Surface } from "./surface";
import { SvgSurface } from "./svg";
import type { Track } from "./track";
import { wordsFor } from "./words";

const map = projection(sampleMiddle);
const track = sampleTrack();
const { route } = prepare(track, map) as { route: Route };
const land = cut(sampleGrid(), lakeLevel, 40);
const signs = signsFor(sampleStops(), map.flat, route, land, true);
const photos = samplePhotoPoints.map((point) => {
  const metres = metresOf(route, point) ?? 0;
  return { ...spotOn(route, land, metres), metres, photo: { width: 96, height: 72, address: "data:," }, caption: "", hold: 2 };
});
const words = wordsFor("en", "km", "pace");
const measure: Surface["measure"] = (text, size) => text.length * size * 0.52;
const quiet = { metres: 0, pause: null, close: 0, finish: 0, begin: 1 };
const paintLand = () => undefined;

/** The numbers on the distance marks, and how clearly they are drawn. */
function marksOf(shown: Route, width: number, height: number) {
  const scene = makeScene({ route: shown, land, look: { ...startLook, camera: "whole", marks: true }, signs, words });
  const marks: { text: string; x: number; y: number; alpha: number }[] = [];
  const surface = new SvgSurface(width, height, { family: "x", measure, title: "" });
  const spy = Object.assign(Object.create(Object.getPrototypeOf(surface)), surface, {
    text(text: string, x: number, y: number, { size, weight, alpha = 1 }: Parameters<Surface["text"]>[3]) {
      if (weight === 700) marks.push({ text, x, y: y - size * 0.35, alpha });
    },
  }) as Surface;
  const prepared = prepareFrame(spy, scene);
  drawMap(spy, { scene, tick: quiet, prepared, paintLand });
  const { unit } = prepared.layout;
  const places = signs.filter(({ kind }) => kind !== "water").map((sign) => onScreen(prepared.whole, sign));
  return { marks, unit, places };
}

describe("distance marks", () => {
  it("never lie on each other or under the symbol of a place", () => {
    // The same way there and back: every mark of the way back meets one of the way there.
    const there = [track.lat, track.lon].map((values) => Float64Array.from([...values, ...[...values].reverse()]));
    const heights = track.ele && Float32Array.from([...track.ele, ...[...track.ele].reverse()]);
    const back: Track = { ...track, lat: there[0], lon: there[1], ele: heights, time: null, heart: null };
    const twice = prepare(back, map).route as Route;
    expect(twice.length).toBeGreaterThan(route.length * 1.9);
    for (const [shown, least] of [[route, 6], [twice, 5]] as const) {
      const { marks, unit, places } = marksOf(shown, 1080, 1350);
      const clear = marks.filter(({ alpha }) => alpha > 0.5);
      expect(clear.length).toBeGreaterThanOrEqual(least);
      for (const [at, { x, y }] of clear.entries()) {
        for (const [left, top] of places) expect(Math.hypot(left - x, top - y) / unit).toBeGreaterThan(24);
        for (const other of clear.slice(at + 1)) expect(Math.hypot(other.x - x, other.y - y) / unit).toBeGreaterThan(24);
      }
    }
  });
});

/** How deep the way runs into the letters of the names, in units. Below nought it stays clear of all of them. And which lines lie under a photo. */
function deepest(surface: Surface, scene: Scene, { layout, whole, sides }: Pick<Prepared, "layout" | "whole" | "sides">) {
  const { unit } = layout;
  const lines = signs.flatMap((sign, index): Box[] => {
    const side = sides[index];
    if (!side || side === "on") return [];
    const { left, top, wide, tall, size, widths, align } = nameBox(surface, scene, sign, whole, layout, side);
    // The summits have their height in a second line, which is shorter.
    const room = { left: 0, center: 0.5, right: 1 }[align];
    return widths.flatMap((own, line): Box[] => (own > 0 ? [{ x: left + (wide - own) * room, y: top + line * size, width: own, height: line ? tall - size : size }] : []));
  });
  const way = Array.from({ length: 500 }, (_, at) => onScreen(whole, spotOn(route, land, (route.length * at) / 499)));
  const inside = way.map(([x, y]) => Math.max(...lines.map((line) => Math.min(x - line.x, line.x + line.width - x, y - line.y, line.y + line.height - y))) / unit);
  const pins = scene.prints.map((print) => pinBox(whole, print, unit, 0));
  return { lines, depth: Math.max(...inside), covered: lines.filter((line) => pins.some((pin) => overlap(line, pin))) };
}

/** Every name that is drawn in one moment of the film: where, and how clearly. */
function namesAt(scene: Scene, width: number, height: number, share: number, close: number) {
  const names: { text: string; x: number; y: number; width: number; height: number; alpha: number }[] = [];
  const surface = new SvgSurface(width, height, { family: "x", measure, title: "" });
  const known = new Set(signs.map(({ name }) => name));
  const spy = Object.assign(Object.create(Object.getPrototypeOf(surface)), surface, {
    text(text: string, x: number, y: number, { size, weight, align = "left", alpha = 1 }: Parameters<Surface["text"]>[3]) {
      const wide = measure(text, size, weight);
      if (known.has(text)) names.push({ text, x: x - wide * { left: 0, center: 0.5, right: 1 }[align], y: y - size * 0.855, width: wide, height: size, alpha });
    },
  }) as Surface;
  const prepared = prepareFrame(spy, scene);
  drawFrame(spy, { scene, tick: { ...quiet, metres: route.length * share, close }, prepared, paintLand });
  return { names, prepared };
}

describe("names of places", () => {
  const title = { title: "The ridge loop", note: "Trail run" };
  const shapes = [[1920, 1080], [1080, 1080], [1080, 1350], [1080, 1920]] as const;

  it("have a side of their own for the camera that follows, and there the route stays out of their letters as well", () => {
    // Four of the twenty names of the sample were crossed by it in the film, which nobody saw on the whole map. With its photos eight were.
    for (const prints of [[], photos]) {
      for (const [width, height] of shapes) {
        for (const zoom of [1.2, startLook.zoom, 3, 6]) {
          const scene = makeScene({ route, land, look: { ...startLook, zoom }, signs, prints, words, ...title });
          expect(scene.look.camera).toBe("follow");
          const surface = new SvgSurface(width, height, { family: "x", measure, title: "" });
          const { layout, whole, nearSides } = prepareFrame(surface, scene);
          const { lines, depth, covered } = deepest(surface, scene, { layout, whole: closer(whole, scene), sides: nearSides ?? [] });
          const which = `${width} by ${height}, ${zoom}, ${prints.length} photos`;
          expect(lines, which).toHaveLength(8);
          expect(depth, which).toBeLessThan(5);
          expect(covered, which).toEqual([]);
        }
      }
    }
  });

  it("change that side while nobody can read them, and never stand there twice", () => {
    let moved = 0;
    for (const [width, height] of shapes) {
      const scene = makeScene({ route, land, look: startLook, signs, prints: photos, words, ...title });
      for (const share of [0.02, 0.3, 0.47, 0.75]) {
        for (const close of [0, 0.3, 0.49, 0.5, 0.51, 0.7, 1]) {
          const { names, prepared } = namesAt(scene, width, height, share, close);
          expect(new Set(names.map(({ text }) => text)).size).toBe(names.length);
          signs.forEach(({ name }, index) => {
            if (prepared.sides[index] === prepared.nearSides?.[index]) return;
            moved += 1;
            const seen = names.find(({ text }) => text === name)?.alpha ?? 0;
            if (Math.abs(close - 0.5) < 0.02) expect(seen, name).toBeLessThan(0.05);
          });
        }
      }
    }
    expect(moved).toBeGreaterThan(0);
  });

  it("are gone before the profile cuts them", () => {
    let near = 0;
    for (const [width, height] of shapes) {
      const scene = makeScene({ route, land, look: startLook, signs, prints: photos, words, ...title });
      for (let share = 0; share <= 1; share += 0.02) {
        const { names, prepared } = namesAt(scene, width, height, share, 1);
        const { margin, foot, peak, unit } = prepared.layout;
        const heights = ridgeLine(route, 200);
        const y = ridgeScale(route, words, foot, peak);
        for (const name of names) {
          const top = Math.min(...[0, 0.25, 0.5, 0.75, 1].map((part) => y(ridgeAt(heights, Math.min(1, Math.max(0, (name.x + name.width * part - margin) / (width - margin * 2)))))));
          if (name.y + name.height > top - 60 * unit) near += 1;
          if (name.alpha > 0.3) expect(name.y + name.height, `${name.text} at ${share}, ${width} by ${height}`).toBeLessThan(top + unit);
        }
      }
    }
    expect(near).toBeGreaterThan(5);
  });

  it("never have the route running through their letters where the map is seen whole", () => {
    for (const prints of [[], photos]) {
      for (const [width, height, as] of [...shapes.map(([wide, high]) => [wide, high, "film"] as const), [1000, 1414, "poster"], [1414, 1000, "poster"]] as const) {
        const scene = makeScene({ route, land, look: { ...startLook, camera: "whole" }, signs, prints, words, ...title });
        const surface = new SvgSurface(width, height, { family: "x", measure, title: "" });
        const { lines, depth, covered } = deepest(surface, scene, as === "film" ? prepareFrame(surface, scene) : planPoster(surface, scene));
        const which = `${as}, ${width} by ${height}, ${prints.length} photos`;
        expect(lines, which).toHaveLength(8);
        expect(depth, which).toBeLessThan(5);
        expect(covered, which).toEqual([]);
      }
    }
  });

  it("find room on the narrow map of the front page, whose line has something to say", () => {
    const [width, height, unit] = [780, 640, 1.36];
    const scene = makeScene({ route, land, look: { ...startLook, tilt: 1.04, turn: -0.62, camera: "whole", colour: "slope", weight: 11 }, signs, words });
    const surface = new SvgSurface(width, height, { family: "x", measure, title: "" });
    const { lines, depth } = deepest(surface, scene, prepareBare(surface, scene, { box: { x: 48, y: 128, width: width - 96, height: height - 188 }, unit }));
    expect(lines).toHaveLength(8);
    expect(depth).toBeLessThan(5);
    for (const line of lines) expect(Math.min(line.x, line.y, width - line.x - line.width, height - line.y - line.height)).toBeGreaterThan(0);
  });
});
