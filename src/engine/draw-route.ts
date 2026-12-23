// Draws what lies on the land: the way, its marks and names, and the marker.
import { type Box, onScreen, type View } from "./camera";
import { pinBox } from "./draw-photos";
import { clamp, farOf, soft } from "./numbers";
import { closer, type Scene, type Sign, spotOn, stretches, type Trace } from "./scene";
import { blend } from "./sheets";
import { outline, polygon, still, type Surface } from "./surface";

type Line = { trace: Trace; behind: Uint8Array; view: View; colours: readonly string[]; casing: string; width: number; unit: number; focus?: number | null };

/** The part that has been walked: a rim in the colour of the paper, then the line, one colour after the other. */
function drawWalked(surface: Surface, { trace, behind, view, colours, casing, width, unit, focus = null }: Line, to: number): void {
  const parts = stretches(trace, behind, view, 0, to, colours.length > 1);
  const far = parts.filter((part) => part.behind);
  const near = parts.filter((part) => !part.behind);
  // What a mountain hides can still be made out.
  colours.forEach((colour, step) => {
    const mine = far.filter((part) => part.step === step).map((part) => part.points);
    if (mine.length) surface.stroke(outline(mine, false), still, { colour, width: width * 0.55, dash: [width * 0.9, width * 1.1], cap: "butt", alpha: 0.6 });
  });
  if (!near.length) return;
  surface.stroke(outline(near.map((part) => part.points), false), still, { colour: casing, width: width + 5.5 * unit });
  // The others step back, but the way stays in one piece.
  if (focus !== null) surface.stroke(outline(near.map((part) => part.points), false), still, { colour: blend(casing, colours[2], 0.4), width: width * 0.62 });
  colours.forEach((colour, step) => {
    if (focus !== null && step !== focus) return;
    const mine = near.filter((part) => part.step === step).map((part) => part.points);
    if (mine.length) surface.stroke(outline(mine, false), still, { colour, width: focus === null ? width : width * 1.35 });
  });
}

/** The way still to go, dotted as on a hiking map. */
function drawAhead(surface: Surface, { trace, behind, view, casing, unit }: Line, from: number, to: number, colour: string): void {
  const parts = stretches(trace, behind, view, from, to, false);
  const near = parts.filter((part) => !part.behind).map((part) => part.points);
  const far = parts.filter((part) => part.behind).map((part) => part.points);
  const dash = [0.01, 13 * unit];
  if (far.length) surface.stroke(outline(far, false), still, { colour, width: 4 * unit, dash, alpha: 0.35 });
  if (!near.length) return;
  surface.stroke(outline(near, false), still, { colour: casing, width: 9.5 * unit, dash, alpha: 0.9 });
  surface.stroke(outline(near, false), still, { colour, width: 5.6 * unit, dash });
}

export function drawRoute(surface: Surface, scene: Scene, view: View, metres: number, unit: number, rivalMetres = 0, focus: number | null = null): void {
  const { sheet, look, route, rival } = scene;
  const base = { view, casing: sheet.casing, unit };
  const own: Line = { ...base, trace: scene.trace, behind: scene.behind, colours: scene.scale?.colours ?? [sheet.route], width: look.weight * unit, focus };
  if (look.ahead) drawAhead(surface, own, metres, route.length, sheet.ahead);
  if (rival && scene.rivalBehind) {
    const other: Line = { ...base, trace: rival.trace, behind: scene.rivalBehind, colours: [sheet.rival], width: look.weight * unit * 0.8 };
    if (look.ahead) drawAhead(surface, other, rivalMetres, rival.route.length, sheet.rival);
    drawWalked(surface, other, rivalMetres);
  }
  drawWalked(surface, own, metres);
}

/** How far apart the kilometre marks are, so that there are about ten. */
function markStep(length: number, units: "km" | "mi"): number {
  const far = farOf(units);
  const count = length / far;
  return ([0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((step) => count / step <= 14) ?? 1000) * far;
}

type Mark = { readonly text: string; readonly x: number; readonly y: number; readonly alpha: number };

/**
 * The marks as they stand on the picture. One that would lie under the symbol of
 * a place or on an earlier one, as on the way back, steps back until there is room.
 */
function marksOn(view: View, { route, land, words, look, signs }: Scene, unit: number): Mark[] {
  const step = markStep(route.length, words.units);
  const far = farOf(words.units);
  const symbols = (look.places ? signs : []).filter(({ kind }) => kind !== "water").map((sign): Mark => {
    const [x, y] = onScreen(view, sign);
    return { text: "", x, y, alpha: 1 };
  });
  const marks: Mark[] = [];
  for (let metres = step; metres < route.length - step * 0.2; metres += step) {
    const [x, y] = onScreen(view, spotOn(route, land, metres));
    let alpha = 1;
    for (const other of [...symbols, ...marks]) alpha *= 1 - other.alpha * (1 - soft((Math.hypot(other.x - x, other.y - y) / unit - 24) / 9));
    if (alpha > 0.02) marks.push({ text: words.number(metres / far, step < far ? 1 : 0), x, y, alpha });
  }
  return marks;
}

export function drawMarks(surface: Surface, scene: Scene, view: View, unit: number): void {
  const { sheet } = scene;
  const size = 17 * unit;
  for (const { text, x, y, alpha } of marksOn(view, scene, unit)) {
    if (x < -40 || y < -40 || x > surface.width + 40 || y > surface.height + 40) continue;
    surface.disc(x, y, 16.5 * unit, sheet.casing, alpha);
    surface.disc(x, y, 14 * unit, sheet.ink, alpha);
    surface.text(text, x, y + size * 0.35, { size: text.length > 2 ? size * 0.82 : size, weight: 700, colour: sheet.casing, align: "center", tabular: true, alpha });
  }
}

/** Water needs no symbol: its name stands on it. */
function drawSymbol(surface: Surface, { kind }: Sign, x: number, y: number, unit: number, ink: string, halo: string): void {
  const r = 11 * unit;
  const shape = (points: number[], colour: string) => surface.fill(polygon(...points.map((value, index) => (index % 2 ? y : x) + value * r)), still, colour);
  if (kind === "summit") {
    shape([0, -1.55, 1.5, 1.05, -1.5, 1.05], halo);
    shape([0, -1.05, 1.08, 0.8, -1.08, 0.8], ink);
  } else if (kind === "hut") {
    shape([0, -1.5, 1.5, -0.3, 1.5, 1.35, -1.5, 1.35, -1.5, -0.3], halo);
    shape([0, -1.05, 1.1, -0.15, 1.1, 1, 0.32, 1, 0.32, 0.2, -0.32, 0.2, -0.32, 1, -1.1, 1, -1.1, -0.15], ink);
  } else if (kind === "place") {
    surface.disc(x, y, r * 0.95, halo);
    surface.disc(x, y, r * 0.62, ink);
  }
}

/** The places a name can take, seen from its symbol: which way it is written, how far it stands off, and what it costs to stand there. */
const stands = {
  right: { align: "left", gap: 22, cost: 14 },
  left: { align: "right", gap: 22, cost: 14 },
  upright: { align: "left", gap: 10, cost: 20 },
  upleft: { align: "right", gap: 10, cost: 20 },
  downright: { align: "left", gap: 18, cost: 18 },
  downleft: { align: "right", gap: 18, cost: 18 },
  below: { align: "center", gap: 0, cost: 20 },
  above: { align: "center", gap: 0, cost: 20 },
  // Above and below as well, but most of it to one side.
  overleft: { align: "right", gap: -30, cost: 22 },
  overright: { align: "left", gap: -30, cost: 22 },
  underleft: { align: "right", gap: -30, cost: 24 },
  underright: { align: "left", gap: -30, cost: 24 },
  // Beside the photo that is pinned above the symbol, and further off, where the photo was taken a few steps away from it.
  asideright: { align: "left", gap: 36, cost: 26 },
  asideleft: { align: "right", gap: 36, cost: 26 },
  asideupright: { align: "left", gap: 36, cost: 26 },
  asideupleft: { align: "right", gap: 36, cost: 26 },
  farright: { align: "left", gap: 58, cost: 32 },
  farleft: { align: "right", gap: 58, cost: 32 },
  farupright: { align: "left", gap: 58, cost: 32 },
  farupleft: { align: "right", gap: 58, cost: 32 },
} as const;
type Stand = keyof typeof stands;
/** Water carries its name on itself. */
export type Side = Stand | "on";

/** How large names are: small prints are held in the hand, films are watched on phones. */
export type Lettering = { readonly unit: number; readonly letters: number };

/** Where the upper left corner of a name is that stands at this side of a symbol at x and y. */
function cornerOf(side: Side, x: number, y: number, wide: number, tall: number, unit: number): [left: number, top: number] {
  const { align, gap } = side === "on" ? stands.below : stands[side];
  // A short name does not reach beyond its symbol to the other side.
  const off = Math.max(gap * unit, -wide / 2);
  const left = align === "left" ? x + off : align === "right" ? x - off - wide : x - wide / 2;
  if (/^(above|over)/.test(side)) return [left, y - 21 * unit - tall];
  if (/^(below|under)/.test(side)) return [left, y + 17 * unit];
  if (/^(aside|far)?up/.test(side)) return [left, y - 9 * unit - tall];
  return [left, side.startsWith("down") ? y + 2 * unit : y - tall / 2];
}

/** Where a name stands with its symbol, and how much room it takes. */
export function nameBox(surface: Surface, { words }: Scene, sign: Sign, view: View, { unit, letters }: Lettering, side: Side) {
  const [x, y] = onScreen(view, sign);
  const water = sign.kind === "water";
  const size = (water ? 25 : 23) * unit * letters;
  const weight = water ? 560 : 680;
  const height = sign.height === null ? "" : words.join(words.height(sign.height));
  const widths = [surface.measure(sign.name, size, weight), height ? surface.measure(height, size * 0.82, 560) : 0];
  const wide = Math.max(...widths);
  const tall = height ? size * 1.95 : size;
  const [left, top] = cornerOf(side, x, y, wide, tall, unit);
  return { x, y, left, top, wide, tall, size, weight, height, water, widths, align: side === "on" ? "center" : stands[side].align };
}

/** How far a point is from a box. Inside it the distance is below nought. */
const apart = (box: Box, x: number, y: number): number => Math.max(box.x - x, x - box.x - box.width, box.y - y, y - box.y - box.height);

type Point = readonly [x: number, y: number];
/** How far apart, in units, the points are at which a name is asked whether the way runs under it. */
const pace = 6;

/** The ways as lines on the picture: the own one and that of a rival. */
const waysOn = (view: View, { trace, rival }: Scene) => (rival ? [trace, rival.trace] : [trace]).map(({ count, x, y, z, starts }) => ({ starts, points: Array.from({ length: count }, (_, at): Point => onScreen(view, { x: x[at], y: y[at], z: z[at] })) }));

/** The parts of the ways that come into a box, as points that lie `step` apart. */
function wayIn(ways: ReturnType<typeof waysOn>, box: Box, step: number): Point[] {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const found: Point[] = [];
  for (const { starts, points } of ways) {
    for (let at = 1; at < points.length; at += 1) {
      if (starts.has(at)) continue;
      const [ax, ay] = points[at - 1];
      const [bx, by] = points[at];
      if ((ax < box.x && bx < box.x) || (ax > right && bx > right) || (ay < box.y && by < box.y) || (ay > bottom && by > bottom)) continue;
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
      for (let part = 0; part < steps; part += 1) {
        const x = ax + ((bx - ax) * part) / steps;
        const y = ay + ((by - ay) * part) / steps;
        const last = found[found.length - 1];
        // A device that writes every second leaves points closer together than that.
        if (last && Math.hypot(last[0] - x, last[1] - y) < step * 0.75) continue;
        if (x > box.x && x < right && y > box.y && y < bottom) found.push([x, y]);
      }
    }
  }
  return found;
}

/** How much of the way lies under a name whose upper left corner is here. */
function crossings(way: readonly Point[], { wide, tall, size, widths }: Pick<ReturnType<typeof nameBox>, "wide" | "tall" | "size" | "widths">, [left, top]: readonly [number, number], align: "left" | "right" | "center", rim: number): number {
  // The height below a name is mostly shorter than the name, and the corner beside it is free.
  const lines = widths.flatMap((width, line): Box[] => (width > 0 ? [{ x: align === "left" ? left : left + (wide - width) * (align === "right" ? 1 : 0.5), y: top + line * size, width, height: line ? tall - size : size }] : []));
  const whole: Box = { x: left, y: top, width: wide, height: tall };
  let sum = 0;
  for (const point of way) {
    const x = point[0];
    const y = point[1];
    if (apart(whole, x, y) >= rim) continue;
    const near = Math.min(...lines.map((line) => apart(line, x, y)));
    // A line that touches the edge of a name is no harm. One that runs through the letters is.
    if (near < rim) sum += near < 0 ? 0.8 + 2.4 * clamp(-near / (rim * 1.2)) : 0.5;
  }
  return sum / 2;
}

/** From this close to the edge of the picture on, a name fades out. Where it is drawn in full, it stands further in. */
const edge = 31;

export type Placing = {
  /** What no name may cover. */
  readonly avoid?: readonly Box[];
  /** Leaves out a name for which there is no room. */
  readonly strict?: boolean;
  /** Where the names stood before, and how much it is worth to leave them there. */
  readonly before?: readonly (Side | null)[];
  readonly stay?: number;
  /** False while the camera moves over the land: then the edges of the picture are now here and now there. */
  readonly edges?: boolean;
};

/**
 * Finds a side for every name: inside the picture, off everything in `avoid`,
 * off the photos and the other names, and rather not on the route. It is decided
 * once for the whole film, because names that hop from side to side are worse
 * than a tight spot. A name on the route can still be read, one letter under a
 * photo spoils it: no number of crossings weighs as much as a photo. The longest
 * names fit into the fewest places, so they choose first.
 */
export function placeNames(surface: Surface, scene: Scene, view: View, lettering: Lettering, { avoid = [], strict = false, before = [], stay = 12, edges = true }: Placing = {}): (Side | null)[] {
  const { unit } = lettering;
  const { rail, signs, look } = scene;
  const [middle] = onScreen(view, { x: rail.x.reduce((sum, x) => sum + x, 0) / rail.x.length, y: 0, z: scene.pose.base });
  const ways = signs.length ? waysOn(view, scene) : [];
  const pins = scene.prints.map((print) => pinBox(view, print, unit));
  const marks = look.marks ? marksOn(view, scene, unit) : [];
  const taken: Box[] = [];
  const rim = 5 * unit;
  const mark = 16 * unit;
  const inset = edge * unit;
  const shared = (box: Box, left: number, top: number, wide: number, tall: number) => Math.max(0, Math.min(box.x + box.width, left + wide) - Math.max(box.x, left)) * Math.max(0, Math.min(box.y + box.height, top + tall) - Math.max(box.y, top));
  const sides: (Side | null)[] = signs.map(() => "on");
  const sizes = signs.map((sign) => nameBox(surface, scene, sign, view, lettering, "on"));
  const order = signs.map((_, index) => index).sort((a, b) => sizes[b].wide - sizes[a].wide);
  for (const index of order) {
    if (signs[index].kind === "water") continue;
    const { x: atX, y: atY, wide, tall } = sizes[index];
    const area = wide * tall || 1;
    const way = wayIn(ways, { x: atX - wide - 70 * unit, y: atY - tall - 70 * unit, width: (wide + 70 * unit) * 2, height: (tall + 70 * unit) * 2 }, pace * unit);
    const [away, higher]: Stand[] = atX >= middle ? ["right", "upright"] : ["left", "upleft"];
    let best: Side | null = away;
    let least = Number.POSITIVE_INFINITY;
    for (const side of Object.keys(stands) as Stand[]) {
      const corner = cornerOf(side, atX, atY, wide, tall, unit);
      const [left, top] = corner;
      const over = edges ? Math.max(0, inset - left, left + wide + inset - surface.width) + Math.max(0, inset - top, top + tall + inset - surface.height) : 0;
      let cost = side === away ? 0 : side === higher ? 9 : stands[side].cost;
      if (before[index] === side) cost -= stay;
      if (over > 0) cost += 1000 + over / unit;
      for (const box of avoid) if (shared(box, left - rim, top - rim, wide + rim * 2, tall + rim * 2) > 0) cost += 600 + (shared(box, left, top, wide, tall) / area) * 300;
      for (const box of taken) if (shared(box, left, top, wide, tall) > 0) cost += 220 + (shared(box, left, top, wide, tall) / area) * 300;
      for (const box of pins) if (shared(box, left, top, wide, tall) > 0) cost += 260 + (shared(box, left, top, wide, tall) / area) * 300;
      for (const [other, { x, y }] of sizes.entries()) if (other !== index && x > left - rim && x < left + wide + rim && y > top - rim && y < top + tall + rim) cost += 60;
      for (const { x, y } of marks) if (x > left - mark && x < left + wide + mark && y > top - mark && y < top + tall + mark) cost += 60;
      // The route can only make it worse.
      if (cost >= least) continue;
      const crossed = crossings(way, sizes[index], corner, stands[side].align, rim);
      cost += (180 * crossed) / (crossed + 10);
      if (cost < least) {
        least = cost;
        best = side;
      }
    }
    if (strict && least >= 550) best = null;
    sides[index] = best;
    if (!best) continue;
    const [left, top] = cornerOf(best, atX, atY, wide, tall, unit);
    taken.push({ x: left, y: top, width: wide, height: tall });
  }
  return sides;
}

/**
 * The sides once more, for the camera that follows the marker. From close by the
 * same land lies further apart while the names stay as large as they are: a side
 * that was free may now lie on the way. Most names keep theirs, and the others
 * change it once, while the camera moves.
 */
export const placeNamesNear = (surface: Surface, scene: Scene, whole: View, lettering: Lettering, sides: readonly (Side | null)[]): readonly (Side | null)[] =>
  scene.look.camera === "follow" ? placeNames(surface, scene, closer(whole, scene), lettering, { before: sides, stay: 30, edges: false }) : sides;

/** Something that lies on top of the map. Names step back from it, as far as it has come, and are gone when it reaches `depth` units into them. */
export type Cover = { readonly box: Box; readonly share: number; readonly depth: number };

/** Where the names stand: seen from afar, from close by, and how close the camera is. */
export type Places = { readonly far: readonly (Side | null)[]; readonly near?: readonly (Side | null)[]; readonly close?: number };

/** Names of places, with the symbol of what they are. */
export function drawSigns(surface: Surface, scene: Scene, view: View, lettering: Lettering, { far, near = far, close = 0 }: Places, covers: readonly Cover[] = []): void {
  const { unit } = lettering;
  const { sheet, signs } = scene;
  const taken: Box[] = [];
  signs.forEach((sign, index) => {
    // A name that changes its side is gone before it comes back there. Nobody sees it twice.
    const moves = near[index] !== far[index];
    const side = (moves && close > 0.5 ? near : far)[index] ?? null;
    const there = moves ? soft(Math.abs(close * 2 - 1)) : 1;
    const { x, y, left, top, wide, tall, size, weight, height, water, align } = nameBox(surface, scene, sign, view, lettering, side ?? "right");
    if (x < -60 * unit || y < -40 * unit || x > surface.width + 60 * unit || y > surface.height + 40 * unit) return;
    if (taken.some((box) => left < box.x + box.width && left + wide > box.x && top < box.y + box.height && top + tall > box.y)) return;
    drawSymbol(surface, sign, x, y, unit, sheet.ink, sheet.halo);
    // A name that is about to leave the picture or to run under the title or a photo is gone before it is cut. Half a word looks like a mistake.
    const inset = edge * unit;
    const out = Math.max(inset - left, left + wide + inset - surface.width, inset - top, top + tall + inset - surface.height);
    let alpha = there * (1 - soft(out / (27 * unit)));
    for (const { box, share, depth } of covers) alpha *= 1 - share * soft(Math.min(box.x + box.width - left, left + wide - box.x, box.y + box.height - top, top + tall - box.y) / (depth * unit));
    if (!side || alpha < 0.02) return;
    taken.push({ x: left, y: top, width: wide, height: tall });
    const at = align === "left" ? left : align === "right" ? left + wide : x;
    const halo = water ? sheet.water : sheet.halo;
    surface.text(sign.name, at, top + size * 0.855, { size, weight, colour: water ? blend(sheet.shore, sheet.ink, 0.45) : sheet.ink, align, halo, haloWidth: 6 * unit, alpha });
    if (height) surface.text(height, at, top + size * 1.755, { size: size * 0.82, weight: 560, colour: sheet.ink, align, halo, haloWidth: 6 * unit, tabular: true, alpha });
  });
}

export function drawMarker(surface: Surface, x: number, y: number, unit: number, colour: string, rim: string, size = 1): void {
  const r = 17 * unit * size;
  surface.disc(x, y + 2.5 * unit, r + 1.5 * unit, "#000000", 0.18);
  surface.disc(x, y, r, rim);
  surface.disc(x, y, r * 0.66, colour);
}
