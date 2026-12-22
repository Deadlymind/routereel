import { describe, expect, it } from "vitest";
import { type Box, onScreen } from "./camera";
import { clockOf, type Tick } from "./clock";
import { closeUp } from "./close-up";
import { drawFrame, prepareFrame, viewOf } from "./draw-frame";
import { projection } from "./geo";
import { metresOf, prepare, type Route } from "./route";
import { sampleMiddle, samplePhotoPoints, sampleTrack } from "./sample";
import { type Look, makeScene, type Scene, spotOn, startLook } from "./scene";
import type { Surface } from "./surface";
import { SvgSurface } from "./svg";
import { wordsFor } from "./words";

const map = projection(sampleMiddle);
const { route } = prepare(sampleTrack(), map) as { route: Route };
const { route: dog } = prepare(sampleTrack("dog"), map) as { route: Route };
const words = wordsFor("en", "km", "pace");
const measure: Surface["measure"] = (text, size) => text.length * size * 0.55;
const shapes = [[1920, 1080], [1080, 1080], [1080, 1350], [1080, 1920]] as const;
const photos = [[120, 90], [90, 120], [200, 90]] as const;

function film(look: Partial<Look>, [wide, tall]: readonly [number, number], race = false) {
  const prints = samplePhotoPoints.map((point) => {
    const metres = metresOf(route, point) ?? 0;
    return { ...spotOn(route, null, metres), metres, photo: { width: wide, height: tall, address: "data:," }, caption: "Soup", hold: 2.4 };
  });
  const scene = makeScene({ route, rival: race ? { route: dog, names: ["You", "The dog"] } : null, land: null, look: { ...startLook, ...look }, prints, title: "The ridge loop", note: "Trail run", words });
  return { scene, clock: clockOf(route, 20, "even", prints), prints };
}

/** Draws one moment and notes where the photo, the marker and the writing at the top came to lie. */
function drawn(scene: Scene, width: number, height: number, tick: Tick) {
  const surface = new SvgSurface(width, height, { family: "x", measure, title: "" });
  const unit = Math.min(width, height) / 1000;
  const large: Box[] = [];
  const markers: [number, number][] = [];
  const writing: (Box & { text: string })[] = [];
  const spy = Object.assign(Object.create(Object.getPrototypeOf(surface)), surface, {
    text(text: string, x: number, y: number, { size, weight, align = "left", alpha = 1 }: Parameters<Surface["text"]>[3]) {
      const long = measure(text, size, weight);
      if (alpha > 0.02 && ["The ridge loop", "Trail run", "Slope", "%", "You"].some((one) => text.startsWith(one))) writing.push({ text, x: align === "left" ? x : align === "right" ? x - long : x - long / 2, y: y - size * 0.75, width: long, height: size * 0.75 });
    },
    photo(_: unknown, x: number, y: number, wide: number, tall: number) {
      if (wide > 80 * unit) large.push({ x, y, width: wide, height: tall });
    },
    disc(x: number, y: number, radius: number, colour: string) {
      if (colour === scene.sheet.route && Math.abs(radius - 17 * 0.66 * unit) < 0.01) markers.push([x, y]);
    },
  }) as Surface;
  const prepared = prepareFrame(surface, scene);
  drawFrame(spy, { scene, tick, prepared, paintLand: () => undefined });
  return { large, marker: markers[0], writing, unit, peak: prepared.layout.peak };
}

const every = shapes.flatMap((shape) => photos.map((photo) => ({ shape, photo })));

describe("a photo on the way", () => {
  it.each(every)("covers neither the marker nor the writing ($shape, photo $photo)", ({ shape: [width, height], photo }) => {
    for (const camera of ["follow", "whole"] as const) {
      for (const race of [false, true]) {
        const { scene, clock, prints } = film({ camera, colour: race ? "slope" : "plain" }, photo, race);
        for (const [index, print] of prints.entries()) {
          const tick = clock.at(clock.when(print.metres) + 1.2);
          expect(tick.pause?.index).toBe(index);
          const { large, marker: [x, y], writing, unit, peak } = drawn(scene, width, height, tick);
          expect(large).toHaveLength(1);
          const [card] = large;
          // Large enough to be looked at, and inside the picture. A camera that stands still leaves only the room beside the marker.
          expect((card.width * card.height) / (width * height)).toBeGreaterThan(camera === "follow" ? 0.07 : 0.045);
          expect(Math.min(card.x, card.y, width - card.x - card.width, peak - card.y - card.height)).toBeGreaterThan(0);
          const away = Math.hypot(Math.max(card.x - x, 0, x - card.x - card.width), Math.max(card.y - y, 0, y - card.y - card.height));
          expect(away).toBeGreaterThan(20 * unit);
          for (const line of writing) {
            const apart = line.x > card.x + card.width || card.x > line.x + line.width || line.y > card.y + card.height || card.y > line.y + line.height;
            expect([line.text, apart]).toEqual([line.text, true]);
          }
        }
      }
    }
  });

  it("lets the camera glide aside and back without a jump", () => {
    for (const [width, height] of shapes) {
      const { scene, clock } = film({ camera: "follow" }, [120, 90]);
      const surface = new SvgSurface(width, height, { family: "x", measure, title: "" });
      const prepared = prepareFrame(surface, scene);
      let before: [number, number] | null = null;
      for (let seconds = 0; seconds <= clock.total; seconds += 1 / 30) {
        const tick = clock.at(seconds);
        const now = onScreen(viewOf(scene, tick, prepared), spotOn(route, null, tick.metres));
        if (before) expect(Math.hypot(now[0] - before[0], now[1] - before[1])).toBeLessThan(Math.min(width, height) * 0.05);
        expect(now[0]).toBeGreaterThan(0);
        expect(now[0]).toBeLessThan(width);
        expect(now[1]).toBeGreaterThan(0);
        expect(now[1]).toBeLessThan(height);
        before = now;
      }
    }
  });

  it("never brings land into the picture that was not drawn", () => {
    for (const [width, height] of shapes) {
      for (const photo of photos) {
        const { scene, clock } = film({ camera: "follow", zoom: 3 }, photo);
        const prepared = prepareFrame(new SvgSurface(width, height, { family: "x", measure, title: "" }), scene);
        const land = closeUp(scene, prepared.whole, width, height, prepared.cards ?? []);
        for (let seconds = 0; seconds <= clock.total; seconds += 0.1) {
          const tick = clock.at(seconds);
          if (tick.close < 1) continue;
          const view = viewOf(scene, tick, prepared);
          expect(view.scale).toBeCloseTo(land.view.scale, 6);
          // The upper left corner of the picture, on the land that was drawn ahead.
          const x = land.view.left - view.left;
          const y = land.view.top - view.top;
          expect(Math.min(x, y, land.width - x - width, land.height - y - height)).toBeGreaterThan(0);
        }
      }
    }
  });
});
