import { describe, expect, it } from "vitest";
import { type Box, onScreen } from "./camera";
import { drawFrame, drawMap, prepareBare, prepareFrame, viewOf } from "./draw-frame";
import { levelAt, levelSize } from "./draw-levels";
import { overlap, pinBox } from "./draw-photos";
import { projection } from "./geo";
import { cut } from "./land";
import { metresOf, prepare, type Route } from "./route";
import { lakeLevel, sampleMiddle, samplePhotoPoints, sampleStops, sampleTrack } from "./sample";
import { sampleGrid } from "./sample-land";
import { hiddenBehind, makeScene, signsFor, spotOn, startLook } from "./scene";
import type { Surface } from "./surface";
import { SvgSurface } from "./svg";
import { wordsFor } from "./words";

const map = projection(sampleMiddle);
const { route } = prepare(sampleTrack(), map) as { route: Route };
const land = cut(sampleGrid(), lakeLevel, 40);
const signs = signsFor(sampleStops(), map.flat, route, land, true);
const prints = samplePhotoPoints.map((point) => {
  const metres = metresOf(route, point) ?? 0;
  return { ...spotOn(route, land, metres), metres, photo: { width: 96, height: 72, address: "data:," }, caption: "", hold: 2 };
});
const words = wordsFor("en", "km", "pace");
const measure: Surface["measure"] = (text, size) => text.length * size * 0.55;
const quiet = { metres: 0, pause: null, close: 0, finish: 0, begin: 1 };
/** The land itself takes long to draw, and says nothing here. */
const paintLand = () => undefined;

/** Notes what is written: heights on contour lines are turned, names and the title are not. */
function watched(width: number, height: number) {
  const levels: { x: number; y: number; alpha: number }[] = [];
  const others: Box[] = [];
  const surface = new SvgSurface(width, height, { family: "x", measure, title: "" });
  const spy = Object.assign(Object.create(Object.getPrototypeOf(surface)), surface, {
    text(text: string, x: number, y: number, { size, weight, align = "left", alpha = 1, turn }: Parameters<Surface["text"]>[3]) {
      // The middle of the number, not the line it stands on.
      if (turn !== undefined) levels.push({ x: x + Math.sin(turn) * size * 0.34, y: y - Math.cos(turn) * size * 0.34, alpha });
      else if (alpha > 0.5) {
        const wide = measure(text, size, weight);
        others.push({ x: align === "left" ? x : align === "right" ? x - wide : x - wide / 2, y: y - size * 0.8, width: wide, height: size });
      }
    },
  }) as Surface;
  return { spy, levels, others };
}

describe("heights on the contour lines", () => {
  it("stand on their line, and clear of the way, the names, the photos and the edge", () => {
    for (const [width, height] of [[1920, 1080], [1080, 1920]]) {
      const scene = makeScene({ route, land, look: { ...startLook, camera: "whole" }, signs, prints, title: "The ridge loop", words });
      const { spy, levels, others } = watched(width, height);
      const prepared = prepareFrame(spy, scene);
      drawFrame(spy, { scene, tick: quiet, prepared, paintLand });
      const { whole, layout } = prepared;
      const own = levelSize * layout.unit;
      const all = land.labels.map((label) => levelAt(whole, label, layout.unit));
      const way = Array.from({ length: 2000 }, (_, at) => onScreen(whole, spotOn(route, land, (route.length * at) / 1999)));
      const pins = prints.map((print) => pinBox(whole, print, layout.unit, 0));
      expect(levels.length).toBeGreaterThan(5);
      expect(levels.length).toBeLessThan(all.length);
      for (const { x, y, alpha } of levels) {
        expect(alpha).toBe(1);
        expect(Math.min(...all.map((one) => Math.hypot(one.x - x, one.y - y)))).toBeLessThan(0.01);
        expect(Math.min(...way.map(([left, top]) => Math.hypot(left - x, top - y)))).toBeGreaterThan(own);
        expect(Math.min(x, y, width - x, height - y)).toBeGreaterThan(own * 1.5);
        const box = { x: x - own / 2, y: y - own / 2, width: own, height: own };
        expect([...others, ...pins].filter((other) => overlap(box, other))).toEqual([]);
      }
    }
  });

  it("say nothing about a ridge that they only stand behind", () => {
    const scene = makeScene({ route, land, look: startLook, signs, words });
    const { spy } = watched(1920, 1080);
    const { whole, layout, levels } = prepareFrame(spy, scene);
    const seen = levels();
    expect(seen.length).toBeGreaterThan(10);
    for (const [view, chosen] of [[whole, seen.filter(({ far }) => far)], [{ ...whole, scale: whole.scale * startLook.zoom }, seen.filter(({ near }) => near)]] as const) {
      // As far below them on the picture as they are high, and twice as far, the same land goes on.
      for (const lines of [1, 2, 3]) {
        const step = (levelSize * layout.unit * lines) / (view.scale * Math.cos(view.tilt));
        const labels = chosen.map(({ label }) => label);
        const hidden = hiddenBehind({ count: labels.length, x: labels.map(({ x }) => x), y: labels.map(({ y }) => y + step), z: labels.map(({ height }) => height) }, land, scene.pose);
        expect([...hidden].filter(Boolean)).toEqual([]);
      }
    }
  });

  it("keep their distance from the words of a page", () => {
    const scene = makeScene({ route, land, look: { ...startLook, camera: "whole" }, signs, words });
    const { spy } = watched(1440, 900);
    const box = { x: 0, y: 0, width: 1440, height: 900 };
    const free = prepareBare(spy, scene, { box, unit: 1 });
    const [first] = free.levels();
    const { x, y } = levelAt(free.whole, first.label, 1);
    // A line of text that ends one word before the number.
    const line = { x: x - 340, y: y - 12, width: 300, height: 24 };
    const beside = prepareBare(spy, scene, { box, unit: 1, avoid: [line] });
    expect(beside.whole).toEqual(free.whole);
    expect(beside.levels().map(({ label }) => label)).not.toContain(first.label);
    expect(beside.levels().length).toBeGreaterThan(3);
  });

  it("are gone before the edge or the title cuts them while the camera follows", () => {
    const scene = makeScene({ route, land, look: startLook, signs, title: "The ridge loop", words });
    const prepared = prepareFrame(watched(1920, 1080).spy, scene);
    let seen = 0;
    for (let share = 0; share <= 1; share += 0.02) {
      const { spy, levels, others } = watched(1920, 1080);
      const tick = { ...quiet, metres: route.length * share, close: 1 };
      drawFrame(spy, { scene, tick, prepared, paintLand });
      const view = viewOf(scene, tick, prepared);
      const all = land.labels.map((label) => levelAt(view, label, prepared.layout.unit));
      const [title] = others.filter(({ height }) => height > 50);
      for (const { x, y, alpha } of levels) {
        if (alpha < 0.4) continue;
        seen += 1;
        const level = all.find((one) => Math.hypot(one.x - x, one.y - y) < 0.01);
        if (!level) throw new Error("A height stands beside its line");
        expect(Math.min(x - level.across, y - level.down, 1920 - x - level.across, 1080 - y - level.down)).toBeGreaterThan(0);
        expect(overlap({ x: x - 4, y: y - 4, width: 8, height: 8 }, title)).toBe(false);
      }
    }
    expect(seen).toBeGreaterThan(50);
  });

  it("wait until a map that is being turned rests, and are not there without contour lines", () => {
    for (const [lines, moving, wanted] of [[true, false, true], [true, true, false], [false, false, false]] as const) {
      const scene = makeScene({ route, land, look: { ...startLook, lines }, signs, words });
      const { spy, levels } = watched(1000, 1000);
      drawMap(spy, { scene, tick: quiet, prepared: prepareFrame(spy, scene), paintLand, moving });
      expect(levels.length > 0).toBe(wanted);
    }
  });
});
