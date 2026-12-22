import { describe, expect, it } from "vitest";
import { onScreen } from "./camera";
import { drawPoster, planPoster } from "./draw-poster";
import { projection } from "./geo";
import { writeGpx } from "./gpx";
import { readFile } from "./read";
import { endsOf, prepare, type Route, zonesFor } from "./route";
import { sampleMiddle, sampleTrack } from "./sample";
import { makeScene, startLook } from "./scene";
import { type Outline, type Surface, place } from "./surface";
import { SvgSurface } from "./svg";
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
    const { scene, plan, surface } = poster(`<script>alert("1 & 2")</script>`);
    drawPoster(surface, { scene, plan });
    const text = surface.document();
    expect(text.startsWith("<svg ")).toBe(true);
    expect(text.endsWith("</svg>")).toBe(true);
    expect(text).not.toContain("<script");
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

describe("the saved route", () => {
  it("can be opened again and holds nothing of the hidden part", async () => {
    const text = writeGpx(route, map, "Up & over");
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
});
