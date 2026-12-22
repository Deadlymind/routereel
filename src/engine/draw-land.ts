// Draws the land: a hiking map from above, a relief of paper layers at an angle.
import { onScreen, plane, type View } from "./camera";
import { type Label, type Land, heightAt } from "./land";
import { clamp, roundStep } from "./numbers";
import { blend, type Sheet, tint } from "./sheets";
import { type Outline, outline, place, polygon, still, type Surface } from "./surface";

export type LandLook = {
  /** One for a picture 1000 pixels across its shorter side. */
  readonly unit: number;
  readonly lines: boolean;
  /** Whether heights are written on the contour lines. */
  readonly heights: boolean;
  /** Fewer points and no fine lines, for a map that is being turned. */
  readonly quick?: boolean;
};

const everything = (surface: Surface) => polygon(0, 0, surface.width, 0, surface.width, surface.height, 0, surface.height);

/** Without heights there are no contour lines. A grid of whole kilometres shows how large everything is. */
function drawSquares(surface: Surface, view: View, sheet: Sheet, unit: number): void {
  const step = roundStep((surface.width / view.scale) * 0.09, [1, 2, 5, 10]);
  const reach = (Math.hypot(surface.width, surface.height) / view.scale) * 0.8;
  const cos = Math.cos(view.turn);
  const sin = Math.sin(view.turn);
  // The middle of the picture on the flat map.
  const right = (surface.width / 2 - view.left) / view.scale;
  const down = (surface.height / 2 - view.top) / view.scale / Math.cos(view.tilt);
  const x = right * cos + down * sin;
  const y = down * cos - right * sin;
  const lines: Float32Array[] = [];
  const matrix = plane(view, view.base);
  for (let at = Math.ceil((x - reach) / step) * step; at <= x + reach; at += step) lines.push(Float32Array.from([...place(matrix, at, y - reach), ...place(matrix, at, y + reach)]));
  for (let at = Math.ceil((y - reach) / step) * step; at <= y + reach; at += step) lines.push(Float32Array.from([...place(matrix, x - reach, at), ...place(matrix, x + reach, at)]));
  surface.stroke(outline(lines, false), still, { colour: sheet.line, width: 1.4 * unit });
}

/** Whether higher land stands between a place and somebody looking at it. */
function covered(land: Land, view: View, { x, y, height }: Label): boolean {
  const sin = Math.sin(view.tilt);
  if (sin < 0.02) return false;
  const rise = Math.cos(view.tilt) / (sin * view.lift);
  for (let away = land.grid.cell * 2; height + away * rise < land.high; away += land.grid.cell) {
    if (heightAt(land.grid, x + Math.sin(view.turn) * away, y + Math.cos(view.turn) * away) > height + away * rise + land.step * 0.4) return true;
  }
  return false;
}

const coarse = new WeakMap<Outline, Outline>();
/** The same shape through every third point. */
function simple(shape: Outline): Outline {
  let less = coarse.get(shape);
  if (!less) {
    less = outline(
      shape.parts.filter((part) => part.length >= 60).map((part) => {
        const points: number[] = [];
        for (let at = 0; at < part.length; at += 6) points.push(part[at], part[at + 1]);
        return Float32Array.from(points);
      }),
      true,
      true,
    );
    coarse.set(shape, less);
  }
  return less;
}

/** Draws layer after layer, and lets others work in between. */
export function* landSteps(surface: Surface, land: Land | null, view: View, sheet: Sheet, { unit, lines, heights, quick = false }: LandLook): Generator<number> {
  surface.fill(everything(surface), still, sheet.tints[0]);
  if (!lines) return;
  if (!land) {
    drawSquares(surface, view, sheet, unit);
    return;
  }
  const thin = 1.1 * unit;
  const heavy = 1.9 * unit;
  const range = land.high - land.low || 1;
  const colour = (height: number) => tint(sheet, (height - land.low) / range);

  let dry = land.water === null;
  const flood = () => {
    if (!land.water) return;
    dry = true;
    const matrix = plane(view, land.water.level);
    surface.fill(land.water.area, matrix, sheet.water);
    if (quick) return;
    surface.stroke(land.water.area, matrix, { colour: sheet.shore, width: 1.6 * unit });
  };
  if (quick) {
    const rise = land.step * view.lift * Math.sin(view.tilt) * view.scale;
    const slices = clamp(Math.ceil(rise / (4 * unit)), 1, 4);
    for (const plate of land.plates) {
      if (!dry && land.water && plate.height > land.water.level) flood();
      const top = colour(plate.height);
      const area = simple(plate.area);
      if (rise > 0.6 * unit) for (let slice = 0; slice < slices; slice += 1) surface.fill(area, plane(view, plate.height - land.step * (1 - slice / slices)), blend(sheet.wall, top, sheet.dark ? 0.12 : 0.24));
      const matrix = plane(view, plate.height);
      surface.fill(area, matrix, top);
      surface.stroke(area, matrix, { colour: plate.heavy ? sheet.heavy : sheet.line, width: plate.heavy ? heavy : thin });
    }
    if (!dry) flood();
    return;
  }
  if (Math.sin(view.tilt) < 0.02) {
    const matrix = plane(view, view.base);
    for (const [index, plate] of land.plates.entries()) {
      surface.fill(plate.area, matrix, colour(plate.height));
      yield index / land.plates.length;
    }
    surface.stroke(land.flat.thin, matrix, { colour: sheet.line, width: thin });
    surface.stroke(land.flat.heavy, matrix, { colour: sheet.heavy, width: heavy });
    surface.stroke(land.flat.shade, matrix, { colour: sheet.shade, width: thin * 1.25 });
    surface.stroke(land.flat.lit, matrix, { colour: sheet.lit, width: thin * 1.25 });
    flood();
  } else {
    const rise = land.step * view.lift * Math.sin(view.tilt) * view.scale;
    // The side of a layer is the layer itself, drawn a few times between its foot and its top.
    const slices = clamp(Math.ceil(rise / (2.2 * unit)), 1, 9);
    for (const [index, plate] of land.plates.entries()) {
      if (!dry && land.water && plate.height > land.water.level) flood();
      const top = colour(plate.height);
      const wall = blend(sheet.wall, top, sheet.dark ? 0.12 : 0.24);
      for (let slice = 0; slice < slices; slice += 1) surface.fill(plate.area, plane(view, plate.height - land.step * (1 - slice / slices)), wall);
      const matrix = plane(view, plate.height);
      surface.fill(plate.area, matrix, top);
      surface.stroke(plate.area, matrix, { colour: plate.heavy ? sheet.heavy : sheet.line, width: plate.heavy ? heavy : thin });
      surface.stroke(plate.lit, matrix, { colour: sheet.lit, width: thin * 1.2 });
      yield index / land.plates.length;
    }
    if (!dry) flood();
  }
  if (!heights) return;
  for (const label of land.labels) {
    const matrix = plane(view, label.height);
    const [x, y] = onScreen(view, { x: label.x, y: label.y, z: label.height });
    if (x < 0 || y < 0 || x > surface.width || y > surface.height || covered(land, view, label)) continue;
    let angle = Math.atan2(matrix[1] * label.dx + matrix[3] * label.dy, matrix[0] * label.dx + matrix[2] * label.dy);
    // Never upside down.
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle < -Math.PI / 2) angle += Math.PI;
    const size = 13 * unit;
    surface.text(String(label.height), x - Math.sin(angle) * size * -0.34, y + Math.cos(angle) * size * 0.34, { size, weight: 650, colour: sheet.shade, align: "center", halo: colour(label.height), haloWidth: size * 0.5, turn: angle, tabular: true });
  }
}

export function drawLand(surface: Surface, land: Land | null, view: View, sheet: Sheet, look: LandLook): void {
  for (const _ of landSteps(surface, land, view, sheet, look));
}
