// Draws what lies on the land: the way, its marks and names, the marker, the photos.
import { type Box, onScreen, type View } from "./camera";
import { clamp, soft } from "./numbers";
import { type Print, type Scene, type Sign, spotOn, stretches, type Trace } from "./scene";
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
export function markStep(length: number, units: "km" | "mi"): number {
  const far = units === "km" ? 1000 : 1609.344;
  const count = length / far;
  return ([0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((step) => count / step <= 14) ?? 1000) * far;
}

export function drawMarks(surface: Surface, scene: Scene, view: View, unit: number): void {
  const { route, sheet, words } = scene;
  const step = markStep(route.length, words.units);
  const far = words.units === "km" ? 1000 : 1609.344;
  for (let metres = step; metres < route.length - step * 0.2; metres += step) {
    const [x, y] = onScreen(view, spotOn(route, scene.land, metres));
    if (x < -40 || y < -40 || x > surface.width + 40 || y > surface.height + 40) continue;
    const size = 17 * unit;
    const text = words.number(metres / far, step < far ? 1 : 0);
    surface.disc(x, y, 16.5 * unit, sheet.casing);
    surface.disc(x, y, 14 * unit, sheet.ink);
    surface.text(text, x, y + size * 0.35, { size: text.length > 2 ? size * 0.82 : size, weight: 700, colour: sheet.casing, align: "center", tabular: true });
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
} as const;
type Stand = keyof typeof stands;
/** Water carries its name on itself. */
export type Side = Stand | "on";

function nameBox(surface: Surface, { words, land }: Scene, sign: Sign, view: View, unit: number, side: Side) {
  const [x, y] = onScreen(view, sign);
  const water = sign.kind === "water";
  const size = (water ? 25 : 23) * unit;
  const weight = water ? 560 : 680;
  const height = land && sign.kind === "summit" && sign.height !== null ? words.join(words.height(sign.height)) : "";
  const wide = Math.max(surface.measure(sign.name, size, weight), height ? surface.measure(height, size * 0.82, 560) : 0);
  const tall = height ? size * 1.95 : size;
  const { align, gap } = side === "on" ? stands.below : stands[side];
  const left = align === "left" ? x + gap * unit : align === "right" ? x - gap * unit - wide : x - wide / 2;
  const level = { above: -21 * unit - tall, upright: -9 * unit - tall, upleft: -9 * unit - tall, right: -tall / 2, left: -tall / 2, on: -tall / 2, downright: 2 * unit, downleft: 2 * unit, below: 17 * unit }[side];
  const top = y + level;
  return { x, y, left, top, wide, tall, size, weight, height, water, align };
}

/** From this close to the edge of the picture on, a name fades out. Where it is drawn in full, it stands further in. */
const edge = 31;
/** The small print of a photo, in units: how large it is and how high it floats above its place. */
const pin = { size: 52, lift: 12 };

/**
 * Finds a side for every name: inside the picture, off everything in `avoid`,
 * off the photos and the other names, and rather not on the route. It is decided
 * once for the whole film, because names that hop from side to side are worse
 * than a tight spot. A name on the route can still be read, one letter under a
 * photo spoils it: no number of crossings weighs as much as a photo.
 */
export function placeNames(surface: Surface, scene: Scene, view: View, unit: number, avoid: readonly Box[], strict = false, before: readonly (Side | null)[] = []): (Side | null)[] {
  const { rail, route, land, signs } = scene;
  const [middle] = onScreen(view, { x: rail.x.reduce((sum, x) => sum + x, 0) / rail.x.length, y: 0, z: scene.pose.base });
  const way = signs.length ? Array.from({ length: 240 }, (_, index) => onScreen(view, spotOn(route, land, (route.length * index) / 239))) : [];
  const symbols = signs.map((sign) => onScreen(view, sign));
  const pins = scene.prints.map((print): Box => {
    const [x, y] = onScreen(view, print);
    return { x: x - (pin.size / 2 + 4) * unit, y: y - (pin.size + pin.lift + 4) * unit, width: (pin.size + 8) * unit, height: (pin.size + 8) * unit };
  });
  const taken: Box[] = [];
  const rim = 5 * unit;
  const inset = edge * unit;
  const shared = (box: Box, left: number, top: number, wide: number, tall: number) => Math.max(0, Math.min(box.x + box.width, left + wide) - Math.max(box.x, left)) * Math.max(0, Math.min(box.y + box.height, top + tall) - Math.max(box.y, top));
  return signs.map((sign, index) => {
    if (sign.kind === "water") return "on";
    const [away, higher]: Stand[] = symbols[index][0] >= middle ? ["right", "upright"] : ["left", "upleft"];
    let best: Side | null = away;
    let least = Number.POSITIVE_INFINITY;
    for (const side of Object.keys(stands) as Stand[]) {
      const { left, top, wide, tall } = nameBox(surface, scene, sign, view, unit, side);
      const area = wide * tall || 1;
      const over = Math.max(0, inset - left, left + wide + inset - surface.width) + Math.max(0, inset - top, top + tall + inset - surface.height);
      let cost = side === away ? 0 : side === higher ? 9 : stands[side].cost;
      if (before[index] === side) cost -= 12;
      if (over > 0) cost += 1000 + over / unit;
      for (const box of avoid) if (shared(box, left - rim, top - rim, wide + rim * 2, tall + rim * 2) > 0) cost += 600 + (shared(box, left, top, wide, tall) / area) * 300;
      for (const box of taken) if (shared(box, left, top, wide, tall) > 0) cost += 220 + (shared(box, left, top, wide, tall) / area) * 300;
      for (const box of pins) if (shared(box, left, top, wide, tall) > 0) cost += 260 + (shared(box, left, top, wide, tall) / area) * 300;
      for (const [other, [x, y]] of symbols.entries()) if (other !== index && x > left - rim && x < left + wide + rim && y > top - rim && y < top + tall + rim) cost += 60;
      const crossed = way.filter(([x, y]) => x > left - rim && x < left + wide + rim && y > top - rim && y < top + tall + rim).length;
      cost += Math.min(180, crossed * 9);
      if (cost < least) {
        least = cost;
        best = side;
      }
    }
    if (strict && least >= 550) return null;
    if (best) {
      const { left, top, wide, tall } = nameBox(surface, scene, sign, view, unit, best);
      taken.push({ x: left, y: top, width: wide, height: tall });
    }
    return best;
  });
}

/** Names of places, with the symbol of what they are. */
export function drawSigns(surface: Surface, scene: Scene, view: View, unit: number, sides: readonly (Side | null)[], heading?: Box): void {
  const { sheet, signs } = scene;
  const taken: Box[] = [];
  signs.forEach((sign, index) => {
    const side = sides[index] ?? null;
    const { x, y, left, top, wide, tall, size, weight, height, water, align } = nameBox(surface, scene, sign, view, unit, side ?? "right");
    if (x < -60 * unit || y < -40 * unit || x > surface.width + 60 * unit || y > surface.height + 40 * unit) return;
    if (taken.some((box) => left < box.x + box.width && left + wide > box.x && top < box.y + box.height && top + tall > box.y)) return;
    drawSymbol(surface, sign, x, y, unit, sheet.ink, sheet.halo);
    // A name that is about to leave the picture or to run under the title is gone before it is cut. Half a word looks like a mistake.
    const inset = edge * unit;
    const out = Math.max(inset - left, left + wide + inset - surface.width, inset - top, top + tall + inset - surface.height);
    const under = heading ? Math.min(heading.x + heading.width - left, left + wide - heading.x, heading.y + heading.height - top, top + tall - heading.y) : 0;
    const alpha = (1 - soft(out / (27 * unit))) * (1 - soft(under / (26 * unit)));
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

/** Small prints pinned to the places already passed. */
export function drawPins(surface: Surface, scene: Scene, view: View, metres: number, unit: number, showing: number | null, grown: (index: number) => number): void {
  scene.prints.forEach((print, index) => {
    if (index === showing) return;
    const share = print.metres <= metres + 0.5 ? grown(index) : 0;
    if (share <= 0) return;
    const [x, y] = onScreen(view, print);
    const size = pin.size * unit * share;
    const middle = y - size * 0.5 - pin.lift * unit * share;
    surface.fill(polygon(x - 6 * unit * share, y - 13 * unit * share, x + 6 * unit * share, y - 13 * unit * share, x, y), still, "#ffffff");
    paper(surface, x, middle, size, size, 0, unit * share, 4 * unit * share);
    surface.photo(print.photo, x - size / 2 + 4 * unit * share, middle - size / 2 + 4 * unit * share, size - 8 * unit * share, size - 8 * unit * share);
  });
}

function paper(surface: Surface, x: number, y: number, width: number, height: number, turn: number, unit: number, lift: number): void {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const corners = (dx: number, dy: number) => polygon(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => [x + dx + (a * width * cos - b * height * sin) / 2, y + dy + (a * width * sin + b * height * cos) / 2]));
  surface.fill(corners(lift * 0.4, lift), still, "#0b1712", 0.16);
  surface.fill(corners(0, 1.2 * unit), still, "#0b1712", 0.2);
  surface.fill(corners(0, 0), still, "#ffffff");
}

/** One photo in front of everything, growing out of the place where it was taken. */
export function drawPrint(surface: Surface, print: Print, index: number, view: View, box: { x: number; y: number; width: number; height: number }, { share, seconds }: { share: number; seconds: number }, unit: number, ink: string): void {
  const [px, py] = onScreen(view, print);
  const total = share > 0 ? seconds / share : 1;
  const grow = soft(seconds / 0.32) * soft((total - seconds) / 0.26);
  if (grow <= 0.001) return;
  const wide = box.width > box.height;
  const caption = print.caption.trim();
  const rim = 13 * unit;
  const foot = caption ? 46 * unit : 0;
  const ratio = clamp(print.photo.width / print.photo.height, 0.55, 1.9);
  // As large as fits, but the way stays in sight.
  const mostWide = box.width * (wide ? 0.5 : 0.8);
  const mostTall = box.height * (wide ? 0.86 : 0.52);
  const tall = Math.min(mostTall - foot - rim * 2, (mostWide - rim * 2) / ratio);
  const width = tall * ratio + rim * 2;
  const height = tall + rim * 2 + foot;
  const turn = ((index * 7) % 5) * 0.012 - 0.024;
  let x = px + (px < box.x + box.width / 2 ? 1 : -1) * (width / 2 + 54 * unit);
  let y = py - height * 0.12;
  if (!wide) {
    x = box.x + box.width / 2;
    y = py + (py > box.y + box.height / 2 ? -1 : 1) * (height / 2 + 54 * unit);
  }
  x = clamp(x, box.x + width / 2, box.x + box.width - width / 2);
  y = clamp(y, box.y + height / 2, box.y + box.height - height / 2);
  const cx = px + (x - px) * grow;
  const cy = py + (y - py) * grow;
  surface.stroke(outline([Float32Array.from([px, py, cx, cy])], false), still, { colour: "#ffffff", width: 4 * unit });
  paper(surface, cx, cy, width * grow, height * grow, turn, unit, 12 * unit * grow);
  const down = (-foot / 2) * grow;
  const mx = cx - Math.sin(turn) * down;
  const my = cy + Math.cos(turn) * down;
  surface.photo(print.photo, mx - ((width - rim * 2) / 2) * grow, my - (tall / 2) * grow, (width - rim * 2) * grow, tall * grow, turn);
  if (caption && grow > 0.6) {
    let size = 25 * unit;
    const room = width - rim * 2;
    const long = surface.measure(caption, size, 600);
    if (long > room) size = Math.max(size * 0.62, (size * room) / long);
    const at = (height / 2 - foot / 2 - rim * 0.45 + size * 0.36) * grow;
    surface.text(caption, cx - Math.sin(turn) * at, cy + Math.cos(turn) * at, { size: size * grow, weight: 600, colour: ink, align: "center", turn, alpha: soft((grow - 0.6) / 0.4) });
  }
}
