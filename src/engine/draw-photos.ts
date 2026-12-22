// Photos on the picture: small prints pinned to the places already passed, and
// one large print while the marker stands where it was taken. The large one
// covers neither the marker nor the title: the camera glides aside for it.
import { type Box, onScreen, type View } from "./camera";
import type { Tick } from "./clock";
import { clamp, mix, soft, softBetween } from "./numbers";
import type { Print, Scene } from "./scene";
import { outline, polygon, still, type Surface } from "./surface";

/** The small print of a photo, in units: how large it is and how high it floats above its place. */
const pin = { size: 52, lift: 12 };
/** The room it takes on the picture, with a rim around it that nothing should come into. */
export function pinBox(view: View, print: Print, unit: number, rim = 4): Box {
  const [x, y] = onScreen(view, print);
  const size = (pin.size + rim * 2) * unit;
  return { x: x - size / 2, y: y - (pin.size + pin.lift + rim) * unit, width: size, height: size };
}

export const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function paper(surface: Surface, x: number, y: number, width: number, height: number, turn: number, unit: number, lift: number): void {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const corners = (dx: number, dy: number) => polygon(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => [x + dx + (a * width * cos - b * height * sin) / 2, y + dy + (a * width * sin + b * height * cos) / 2]));
  surface.fill(corners(lift * 0.4, lift), still, "#0b1712", 0.16);
  surface.fill(corners(0, 1.2 * unit), still, "#0b1712", 0.2);
  surface.fill(corners(0, 0), still, "#ffffff");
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

/** Between the marker and a large print. */
const gap = 54;
const rim = 13;

/** The size of a large print that has this much room, with its rim and its caption. */
function sizeOf({ photo, caption }: Print, unit: number, wide: number, tall: number): { width: number; height: number } {
  const foot = caption.trim() ? 46 * unit : 0;
  const ratio = clamp(photo.width / photo.height, 0.55, 1.9);
  const high = Math.min(tall - foot - rim * 2 * unit, (wide - rim * 2 * unit) / ratio);
  return { width: high * ratio + rim * 2 * unit, height: high + rim * 2 * unit + foot };
}

/** The room for large prints: inside the margins and above the profile. */
export type Room = { readonly box: Box; readonly heads: readonly Box[]; readonly wide: boolean; readonly unit: number };

/** Where a large print comes to stand, and how far the camera glides aside to make room for it. */
export type Card = Box & { readonly dx: number; readonly dy: number };

type Way = readonly (readonly [number, number])[];
const areaOf = ({ width, height }: Pick<Box, "width" | "height">) => width * height;

/** The best place on one of the four sides of the marker, below everything in `heads`. */
function placeBeside(print: Print, [px, py]: readonly [number, number], way: Way, { box, heads, wide, unit }: Room, follows: boolean): Card | null {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const far = gap * unit;
  // The marker keeps a little land at its other side.
  const spare = far + 40 * unit;
  const mostWide = box.width * (wide ? 0.5 : 0.8);
  const mostTall = box.height * (wide ? 0.86 : 1);
  const under = (from: number, to: number) => Math.max(box.y, ...heads.filter((head) => head.x < to && head.x + head.width > from).map((head) => head.y + head.height + 20 * unit));
  const cards: Card[] = [];
  for (const side of [1, -1]) {
    const from = px + side * far;
    const room = Math.min(mostWide, follows ? box.width - spare : side > 0 ? right - from : from - box.x);
    const at = (width: number) => (side > 0 ? Math.min(from, right - width) : Math.max(from - width, box.x));
    const first = sizeOf(print, unit, room, mostTall);
    const top = under(at(first.width), at(first.width) + first.width);
    const size = sizeOf(print, unit, room, Math.min(mostTall, bottom - top));
    const x = at(size.width);
    cards.push({ x, y: clamp(py - size.height * 0.62, top, bottom - size.height), ...size, dx: (side > 0 ? x : x + size.width) - from, dy: 0 });
  }
  const top = under(box.x, right);
  for (const side of [-1, 1]) {
    const from = py + side * far;
    const size = sizeOf(print, unit, mostWide, Math.min(mostTall, follows ? bottom - top - spare : side < 0 ? from - top : bottom - from));
    const x = wide ? clamp(px - size.width / 2, box.x, right - size.width) : box.x + (box.width - size.width) / 2;
    const y = side < 0 ? Math.max(top, from - size.height) : Math.min(bottom - size.height, from);
    cards.push({ x, y, ...size, dx: 0, dy: (side < 0 ? y + size.height : y) - from });
  }
  let best: Card | null = null;
  let most = 0;
  for (const [index, card] of cards.entries()) {
    if (card.width < 90 * unit || card.height < 90 * unit) continue;
    const hidden = way.filter(([x, y]) => x + card.dx > card.x && x + card.dx < card.x + card.width && y + card.dy > card.y && y + card.dy < card.y + card.height).length;
    // Large before all else. Then the one that hides less of the way and moves the camera less, and rather beside the marker in a wide picture, above or below it in others.
    const worth = Math.sqrt(areaOf(card)) / unit - (hidden / (way.length || 1)) * 260 - Math.hypot(card.dx, card.dy) / unit / 10 + (wide === (index < 2) ? 40 : 0);
    if (worth <= most) continue;
    most = worth;
    best = card;
  }
  return best;
}

/**
 * Finds the place of a large print. A camera that follows glides aside until
 * the photo fits. One that stands still does not, so there the photo is as
 * large as the sides of the marker allow. Where the writing at the top would
 * leave it next to nothing, that gives way.
 */
export function placeCard(print: Print, view: View, way: Way, room: Room, follows: boolean): Card | null {
  const marker = onScreen(view, print);
  const clear = placeBeside(print, marker, way, room, follows);
  const loose = placeBeside(print, marker, way, { ...room, heads: [] }, follows);
  return clear && loose && areaOf(clear) > areaOf(loose) * 0.55 ? clear : loose;
}

/** While the camera is on its way, or stands where no side has room: a place next to the marker, wherever that is. The title gives way. */
function placeAnywhere(print: Print, [px, py]: readonly [number, number], { box, wide, unit }: Room): Box {
  const above = py > box.y + box.height / 2;
  const free = above ? py - gap * unit - box.y : box.y + box.height - py - gap * unit;
  const size = sizeOf(print, unit, box.width * (wide ? 0.5 : 0.8), wide ? box.height * 0.86 : Math.min(box.height * 0.62, free));
  const x = wide ? (px < box.x + box.width / 2 ? px + gap * unit : px - gap * unit - size.width) : box.x + (box.width - size.width) / 2;
  const y = wide ? py - size.height * 0.62 : above ? py - gap * unit - size.height : py + gap * unit;
  return { x: clamp(x, box.x, box.x + box.width - size.width), y: clamp(y, box.y, box.y + box.height - size.height), ...size };
}

type Pause = NonNullable<Tick["pause"]>;
/** From 0 to 1 while something comes, and back to 0 before the marker walks on. */
const during = ({ share, seconds }: Pause, coming: number, going: number) => soft(seconds / coming) * soft((share > 0 ? seconds / share : 1) / going - seconds / going);

/** How far the camera has glided aside for the print that is being shown. */
export function aside(scene: Scene, tick: Tick, cards: readonly (Card | null)[] | undefined): readonly [number, number] {
  const card = tick.pause && cards?.[tick.pause.index];
  if (!tick.pause || !card || scene.look.camera !== "follow") return [0, 0];
  const share = softBetween(0.85, 1, tick.close) * during(tick.pause, 0.55, 0.5);
  return [card.dx * share, card.dy * share];
}

export type Shown = { readonly print: Print; readonly index: number; readonly box: Box; readonly from: readonly [number, number]; readonly grow: number };

/** The large print of this moment, or null. `view` has already glided aside. */
export function shownAt(scene: Scene, tick: Tick, view: View, cards: readonly (Card | null)[] | undefined, room: Room): Shown | null {
  const { pause } = tick;
  const print = pause && scene.prints[pause.index];
  if (!pause || !print) return null;
  const grow = during(pause, 0.32, 0.26);
  if (grow <= 0.001) return null;
  const from = onScreen(view, print);
  const near = scene.look.camera === "follow" ? softBetween(0.85, 1, tick.close) : 1;
  const card = cards?.[pause.index];
  const loose = near < 1 || !card ? placeAnywhere(print, from, room) : card;
  const one = (key: keyof Box) => (card ? mix(loose[key], card[key], near) : loose[key]);
  return { print, index: pause.index, box: { x: one("x"), y: one("y"), width: one("width"), height: one("height") }, from, grow };
}

/** One photo in front of everything, growing out of the place where it was taken. */
export function drawPrint(surface: Surface, { print, index, box, from: [px, py], grow }: Shown, unit: number, ink: string): void {
  const { width, height } = box;
  const caption = print.caption.trim();
  const edge = rim * unit;
  const foot = caption ? 46 * unit : 0;
  const tall = height - edge * 2 - foot;
  const turn = ((index * 7) % 5) * 0.012 - 0.024;
  const cx = mix(px, box.x + width / 2, grow);
  const cy = mix(py, box.y + height / 2, grow);
  // From the rim of the marker to the photo.
  const away = Math.hypot(cx - px, cy - py);
  const rest = (16 * unit) / (away || 1);
  if (rest < 1) surface.stroke(outline([Float32Array.from([mix(px, cx, rest), mix(py, cy, rest), cx, cy])], false), still, { colour: "#ffffff", width: 4 * unit });
  paper(surface, cx, cy, width * grow, height * grow, turn, unit, 12 * unit * grow);
  const down = (-foot / 2) * grow;
  const mx = cx - Math.sin(turn) * down;
  const my = cy + Math.cos(turn) * down;
  surface.photo(print.photo, mx - ((width - edge * 2) / 2) * grow, my - (tall / 2) * grow, (width - edge * 2) * grow, tall * grow, turn);
  if (!caption || grow <= 0.6) return;
  let size = 27 * unit;
  const space = width - edge * 2;
  const long = surface.measure(caption, size, 600);
  if (long > space) size = Math.max(size * 0.6, (size * space) / long);
  const at = (height / 2 - foot / 2 - edge * 0.45 + size * 0.36) * grow;
  surface.text(caption, cx - Math.sin(turn) * at, cy + Math.cos(turn) * at, { size: size * grow, weight: 600, colour: ink, align: "center", turn, alpha: soft((grow - 0.6) / 0.4) });
}
