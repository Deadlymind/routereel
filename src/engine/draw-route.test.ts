import { describe, expect, it } from "vitest";
import { type Box, onScreen } from "./camera";
import { drawMap, type Prepared, prepareBare, prepareFrame } from "./draw-frame";
import { planPoster } from "./draw-poster";
import { nameBox } from "./draw-route";
import { projection } from "./geo";
import { cut } from "./land";
import { prepare, type Route } from "./route";
import { lakeLevel, sampleMiddle, sampleStops, sampleTrack } from "./sample";
import { sampleGrid } from "./sample-land";
import { makeScene, type Scene, signsFor, spotOn, startLook } from "./scene";
import type { Surface } from "./surface";
import { SvgSurface } from "./svg";
import type { Track } from "./track";
import { wordsFor } from "./words";

const map = projection(sampleMiddle);
const track = sampleTrack();
const { route } = prepare(track, map) as { route: Route };
const land = cut(sampleGrid(), lakeLevel, 40);
const signs = signsFor(sampleStops(), map.flat, route, land, true);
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

/** How deep the way runs into the letters of the names, in units. Below nought it stays clear of all of them. */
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
  return { lines, depth: Math.max(...inside) };
}

describe("names of places", () => {
  it("never have the route running through their letters where the map is seen whole", () => {
    const title = { title: "The ridge loop", note: "Trail run" };
    for (const [width, height] of [[1920, 1080], [1080, 1080], [1080, 1350], [1080, 1920]]) {
      const scene = makeScene({ route, land, look: { ...startLook, camera: "whole" }, signs, words, ...title });
      const surface = new SvgSurface(width, height, { family: "x", measure, title: "" });
      const { lines, depth } = deepest(surface, scene, prepareFrame(surface, scene));
      expect(lines, `${width} by ${height}`).toHaveLength(8);
      expect(depth, `${width} by ${height}`).toBeLessThan(5);
    }
    for (const [width, height] of [[1000, 1414], [1414, 1000]]) {
      const scene = makeScene({ route, land, look: startLook, signs, words, ...title });
      const surface = new SvgSurface(width, height, { family: "x", measure, title: "" });
      const { lines, depth } = deepest(surface, scene, planPoster(surface, scene));
      expect(lines, `${width} by ${height}`).toHaveLength(8);
      expect(depth, `${width} by ${height}`).toBeLessThan(5);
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
