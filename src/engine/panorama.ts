// The photos of the sample. Nobody has ever stood there with a camera, so the
// view is worked out from the land itself: which ridges can be seen from this
// place in this direction, layer behind layer.
import { type Grid, heightAt } from "./land";
import { hills } from "./noise";
import { clamp, mix } from "./numbers";
import { blend } from "./sheets";
import { polygon, still, type Surface } from "./surface";

export type Outlook = {
  readonly x: number;
  readonly y: number;
  /** Radians clockwise from north. */
  readonly towards: number;
  /** Radians from the left to the right edge. */
  readonly wide: number;
  readonly sky: readonly [string, string, string, string];
  readonly sun: { readonly at: number; readonly high: number; readonly colour: string } | null;
  readonly near: string;
  readonly far: string;
  readonly water: string;
  readonly lake: number;
  /** Radians the camera looks below the horizon. */
  readonly down: number;
};

export function drawPanorama(surface: Surface, grid: Grid, view: Outlook): void {
  const { width, height } = surface;
  const columns = 240;
  const eye = heightAt(grid, view.x, view.y) + 9;
  const scale = width / view.wide;
  const horizon = height * 0.4 - view.down * scale * 0.5;
  // Heights are doubled here too, as on the map.
  const rise = 1.7;
  const onto = (angle: number) => horizon - angle * scale;

  view.sky.forEach((colour, band) => {
    const top = band === 0 ? 0 : horizon * (0.28 + band * 0.22);
    surface.fill(polygon(0, top, width, top, width, height, 0, height), still, colour);
  });
  if (view.sun) surface.disc(width * view.sun.at, height * view.sun.high, width * 0.055, view.sun.colour);

  const layers = 13;
  const nearest = 70;
  const furthest = 9000;
  const edge = (layer: number) => nearest * (furthest / nearest) ** (layer / layers);
  const wood = hills(3);
  // The lake first of all: from which angle to which angle it can be seen in every direction.
  const shore: [number, number, number][] = [];
  let shoreLayer = layers;
  for (let column = 0; column <= columns; column += 1) {
    const angle = view.towards + (column / columns - 0.5) * view.wide;
    const above = (away: number) => heightAt(grid, view.x + Math.sin(angle) * away, view.y - Math.cos(angle) * away) - view.lake;
    let hidden = Number.NEGATIVE_INFINITY;
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    let before = above(nearest);
    for (let away = nearest; away < 4200; ) {
      const next = away * 1.012;
      const now = above(next);
      const angleAt = (distance: number) => Math.atan2((view.lake - eye) * rise, distance);
      if (now < 0 || before < 0) {
        // Exactly at the water's edge, or the shore would have steps.
        const cross = before > 0 !== now > 0 ? away + ((next - away) * before) / (before - now) : null;
        for (const seen of [cross === null || before < 0 ? angleAt(away) : angleAt(cross), cross === null || now < 0 ? angleAt(next) : angleAt(cross)]) {
          if (seen < hidden) continue;
          low = Math.min(low, seen);
          high = Math.max(high, seen);
        }
        shoreLayer = Math.min(shoreLayer, Math.floor((Math.log(away / nearest) / Math.log(furthest / nearest)) * layers));
      }
      hidden = Math.max(hidden, Math.atan2((Math.max(now, 0) + view.lake - eye) * rise, next));
      before = now;
      away = next;
    }
    if (high > low) shore.push([(column / columns) * width, onto(high), onto(low)]);
  }
  for (let layer = layers - 1; layer >= 0; layer -= 1) {
    const line: number[] = [];
    for (let column = 0; column <= columns; column += 1) {
      const angle = view.towards + (column / columns - 0.5) * view.wide;
      let high = Number.NEGATIVE_INFINITY;
      const steps = 22;
      for (let step = 0; step <= steps; step += 1) {
        const away = mix(edge(layer), edge(layer + 1), step / steps);
        const height = heightAt(grid, view.x + Math.sin(angle) * away, view.y - Math.cos(angle) * away);
        high = Math.max(high, Math.atan2((Math.max(height, view.lake) - eye) * rise, away));
      }
      // Trees up to the tree line, larger the closer they are.
      const away = edge(layer);
      const tall = away < 2600 ? ((14 * scale) / away) * 0.5 * Math.max(0, 0.35 + wood(column * 0.33 + layer * 9, layer * 3.7)) * (column % 2 ? 1 : 0.25) : 0;
      line.push((column / columns) * width, onto(high) - tall);
    }
    const share = clamp((layer / (layers - 1)) ** 0.8);
    surface.fill(polygon(...line, width, height, 0, height), still, blend(view.near, view.far, share));
    if (layer === shoreLayer && shore.length > 2) {
      const upper = shore.flatMap(([x, top]) => [x, top]);
      const lower = [...shore].reverse().flatMap(([x, , bottom]) => [x, bottom]);
      surface.fill(polygon(...upper, ...lower), still, view.water);
    }
  }
}

const day = { sky: ["#8fc0d4", "#a9d0de", "#c6e0e6", "#e4efea"], near: "#1e3b2f", far: "#a9c6bd", water: "#3e86a6" } as const;
const evening = { sky: ["#c95a4a", "#e07f55", "#f0a868", "#f8d398"], near: "#2b1f33", far: "#d98f6c", water: "#a8506b" } as const;

export const sampleOutlooks = (lake: number): readonly Outlook[] => [
  { ...day, x: -1930, y: 960, towards: 1.35, wide: 1.25, down: 0.18, sun: null, lake },
  { ...day, sky: ["#6fb0cc", "#8fc0d4", "#b4d6e0", "#dcebea"], x: 170, y: -1900, towards: 3.05, wide: 1.5, down: 0.55, sun: { at: 0.78, high: 0.16, colour: "#fbfcf7" }, lake },
  { ...evening, x: 2330, y: 0, towards: 4.75, wide: 1.35, down: 0.2, sun: { at: 0.4, high: 0.27, colour: "#fdf2da" }, lake },
];
