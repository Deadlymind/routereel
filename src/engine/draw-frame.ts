// One picture of the film: land, way, photos, and on top the title, the legend
// and the profile with the numbers in it.
import { t } from "@/i18n";
import { aim, around, type Box, onScreen, type View } from "./camera";
import type { Tick } from "./clock";
import { converter, type Measure } from "./colour";
import { drawLand } from "./draw-land";
import { drawLevels, type Level, levelsFor } from "./draw-levels";
import { aside, type Card, drawPins, drawPrint, overlap, placeCard, type Room, type Shown, shownAt } from "./draw-photos";
import { type Cover, drawMarker, drawMarks, drawRoute, drawSigns, placeNames, placeNamesNear, type Side } from "./draw-route";
import { clamp, metresPerFoot, mix, once, soft } from "./numbers";
import { type Standing, standing } from "./race";
import { momentAt, type Route } from "./route";
import { type Figure, type Scene, spotOn, viewAt, wholeView } from "./scene";
import { outline, polygon, still, type Surface } from "./surface";
import type { Reading, Words } from "./words";

export type Layout = {
  /** One for a picture 1000 pixels across its shorter side. */
  readonly unit: number;
  /** How much larger than on paper the small writing is. */
  readonly letters: number;
  readonly margin: number;
  /** Where the map is not covered by anything. */
  readonly free: Box;
  /** The profile stands on this line and rises up to that one. */
  readonly foot: number;
  readonly peak: number;
  /** The numbers stand on this line. */
  readonly numbers: number;
  readonly figures: readonly Figure[];
};

const figureNames: Record<Figure, () => string> = {
  distance: () => t("Distance"),
  height: () => t("Height"),
  tempo: () => t("Pace"),
  heart: () => t("Heart rate"),
  time: () => t("Time"),
};
const measureNames: Record<Measure, () => string> = {
  slope: () => t("Slope"),
  speed: () => t("Speed"),
  height: () => t("Height"),
  heart: () => t("Heart rate"),
};

/** The numbers this route can show. */
const knownFigures = (route: Route, wanted: readonly Figure[]): Figure[] =>
  wanted.filter((figure) => figure === "distance" || (figure === "height" && route.z) || (figure === "heart" && route.heart) || ((figure === "tempo" || figure === "time") && route.duration));

export type Block = { readonly lines: readonly string[]; readonly size: number };

/** Cuts a text in two where both lines come out most even. Languages without spaces are cut between letters. */
export function halved(surface: Surface, text: string, weight: number): readonly [string, string] {
  const pieces = text.includes(" ") ? text.split(/(?<= )/) : [...text];
  let best = 1;
  let widest = Number.POSITIVE_INFINITY;
  for (let at = 1; at < pieces.length; at += 1) {
    const wide = Math.max(surface.measure(pieces.slice(0, at).join("").trim(), 100, weight), surface.measure(pieces.slice(at).join("").trim(), 100, weight));
    if (wide < widest) {
      widest = wide;
      best = at;
    }
  }
  return [pieces.slice(0, best).join("").trim(), pieces.slice(best).join("").trim()];
}

function titleBlock(surface: Surface, text: string, room: number, unit: number): Block {
  const weight = 800;
  const words = text.trim();
  if (!words) return { lines: [], size: 0 };
  let size = 74 * unit;
  const long = surface.measure(words, size, weight);
  if (long <= room) return { lines: [words], size };
  size = Math.max(size * 0.72, (size * room) / long);
  if (surface.measure(words, size, weight) <= room) return { lines: [words], size };
  const lines = halved(surface, words, weight).filter(Boolean);
  return { lines, size: Math.min(size, ...lines.map((line) => (size * room) / surface.measure(line, size, weight))) };
}

const isWide = ({ width, height }: Pick<Surface, "width" | "height">) => width > height * 1.2;

/** What stands at the top: the title, line by line and with the one below it, and beside it or below it the legend and who leads the race. */
type Heads = { readonly title?: readonly Box[]; readonly legend?: Box; readonly race?: Box };
const boxesOf = ({ title = [], legend, race }: Heads): Box[] => [...title, legend, race].filter((box) => box !== undefined);

/** How large the legend is. On a wide picture it stands in a corner, else it goes from margin to margin. */
export const legendSize = { wide: 400, tall: 88 };
function titleOf(surface: Surface, { title, scale, look, rival }: Scene, unit: number, margin: number): Block {
  const shared = isWide(surface) && (Boolean(scale && look.legend) || Boolean(rival));
  return titleBlock(surface, title, (surface.width - margin * 2) * (shared ? 0.6 : 1), unit);
}

function headsOf(surface: Surface, scene: Scene, unit: number, margin: number): Heads {
  const { note, words, look, scale, rival } = scene;
  const wide = isWide(surface);
  const { lines, size } = titleOf(surface, scene, unit, margin);
  const rows = lines.map((line) => ({ width: surface.measure(line, size, 800), height: size * 1.02 }));
  if (note.trim()) rows.push({ width: surface.measure(note.trim(), 31 * unit, 560), height: 44 * unit });
  let below = margin;
  const title = rows.map(({ width, height }): Box => {
    below += height;
    return { x: words.rtl ? surface.width - margin - width : margin, y: below - height, width, height };
  });
  let y = wide ? margin : below + 22 * unit;
  const beside = (width: number, height: number): Box => ({ x: wide !== words.rtl ? surface.width - margin - width : margin, y, width, height });
  const legend = scale && look.legend ? beside(wide ? legendSize.wide * unit : surface.width - margin * 2, legendSize.tall * unit) : undefined;
  if (legend) y += legend.height + 12 * unit;
  const race = rival ? beside(Math.max(...rival.names.map((name) => surface.measure(`${name}  +0:00:00`, 30 * unit, 760))) + 34 * unit, 73 * unit) : undefined;
  return { title, legend, race };
}

function layoutOf(surface: Surface, scene: Scene): Layout {
  const { width, height } = surface;
  const { look, route } = scene;
  const unit = Math.min(width, height) / 1000;
  const wide = isWide(surface);
  const tall = height > width * 1.6;
  const margin = (wide ? 58 : 62) * unit;
  const figures = knownFigures(route, look.figures);
  const profile = look.profile && route.z !== null;
  // Apps that play tall films cover their lower edge with buttons. The numbers stay above them.
  const covered = (tall ? 170 : wide ? 34 : 44) * unit;
  const numbers = height - covered;
  const foot = figures.length ? numbers - 104 * unit : height - (tall ? 150 : 40) * unit;
  const peak = profile ? foot - (wide ? 128 : tall ? 190 : 150) * unit : foot;
  const heads = headsOf(surface, scene, unit, margin);
  const top = Math.max(margin, ...boxesOf(wide ? { title: heads.title } : heads).map((head) => head.y + head.height + 26 * unit));
  const lower = profile ? mix(foot, peak, 0.85) - 20 * unit : figures.length ? foot - 12 * unit : height - margin;
  return { unit, letters: wide ? 1.1 : 1.2, margin, free: { x: margin + 14 * unit, y: top, width: width - margin * 2 - 28 * unit, height: Math.max(height * 0.2, lower - top) }, foot, peak, numbers, figures };
}

/** The outline of the profile: one height for every few pixels. */
export function ridgeLine(route: Route, count: number): Float32Array {
  const heights = new Float32Array(count);
  if (!route.z) return heights;
  let from = 0;
  for (let at = 0; at < count; at += 1) {
    const until = (route.length * (at + 0.5)) / (count - 1);
    let sum = 0;
    let seen = 0;
    while (from < route.count && route.d[from] <= until) {
      sum += route.z[from];
      seen += 1;
      from += 1;
    }
    heights[at] = seen > 1 ? sum / seen : momentAt(route, (route.length * at) / (count - 1)).z;
  }
  // Satellites are bad at heights. Without this a flat road looks like a comb.
  const read = (at: number) => heights[clamp(at, 0, count - 1)];
  return heights.map((height, at) => (read(at - 2) + read(at + 2) + 2 * (read(at - 1) + read(at + 1)) + 3 * height) / 9);
}

/** The height of a profile at a share of the way. */
export function ridgeAt(heights: ArrayLike<number>, share: number): number {
  const spot = clamp(share) * (heights.length - 1);
  const index = Math.min(heights.length - 2, Math.floor(spot));
  return mix(heights[index], heights[index + 1], spot - index);
}

/** Heights on the picture. A route without hills must not look like the Alps. */
export function ridgeScale(route: Route, words: Words, foot: number, peak: number): (height: number) => number {
  const low = route.low ?? 0;
  const least = words.units === "km" ? 60 : 200 * metresPerFoot;
  const range = Math.max((route.high ?? 0) - low, least);
  return (height) => mix(foot, peak, 0.12 + (0.88 * (height - low)) / range);
}

function drawTitle(surface: Surface, scene: Scene, { unit, margin }: Layout, alpha: number): void {
  const { sheet, note, words } = scene;
  const { lines, size } = titleOf(surface, scene, unit, margin);
  const x = words.rtl ? surface.width - margin : margin;
  const align = words.rtl ? "right" : "left";
  let y = margin;
  for (const line of lines) {
    y += size * 0.86;
    surface.text(line, x, y, { size, weight: 800, colour: sheet.ink, align, halo: sheet.halo, haloWidth: 12 * unit, rtl: words.rtl, alpha });
    y += size * 0.16;
  }
  if (note.trim()) surface.text(note.trim(), x, y + (lines.length ? 34 : 28) * unit, { size: 31 * unit, weight: 560, colour: sheet.ink, align, halo: sheet.halo, haloWidth: 9 * unit, rtl: words.rtl, alpha });
}

/** How the colours of the line are to be read. Each step is as wide as its share of the way. */
export function drawLegend(surface: Surface, scene: Scene, { unit, margin }: Pick<Layout, "unit" | "margin">, top: number, alpha = 1): void {
  const { scale, sheet, words, route } = scene;
  if (!scale) return;
  const wide = isWide(surface);
  const room = wide ? legendSize.wide * unit : surface.width - margin * 2;
  const right = surface.width - margin;
  const start = wide !== words.rtl ? right - room : margin;
  const { show } = converter(scale.measure, words.units, words.tempo);
  const size = 23 * unit;
  const write = (value: number): string => {
    if (scale.measure === "slope") return words.number(show(value));
    if (scale.measure === "speed" && words.tempo === "pace") return words.time(show(value) * 60);
    return words.number(show(value), scale.measure === "speed" && show(value) % 1 ? 1 : 0);
  };
  const unitText = { slope: "%", speed: words.tempoOf(3).unit, height: words.height(100).unit, heart: words.heart(100).unit }[scale.measure];
  const name = scale.measure === "speed" && words.tempo === "pace" ? t("Pace") : measureNames[scale.measure]();
  surface.text(name, words.rtl ? start + room : start, top + size, { size, weight: 680, colour: sheet.ink, align: words.rtl ? "right" : "left", halo: sheet.halo, haloWidth: 7 * unit, rtl: words.rtl, alpha });
  surface.text(unitText, words.rtl ? start : start + room, top + size, { size, weight: 560, colour: sheet.ink, align: words.rtl ? "left" : "right", halo: sheet.halo, haloWidth: 7 * unit, alpha });
  const y = top + size + 13 * unit;
  const high = 15 * unit;
  // Every step keeps room for its colour, even when it is rare.
  const least = 0.07;
  const shares = scale.metres.map((metres) => Math.max(least, metres / route.length));
  const all = shares.reduce((sum, share) => sum + share, 0);
  surface.fill(polygon(start - 3 * unit, y - 3 * unit, start + room + 3 * unit, y - 3 * unit, start + room + 3 * unit, y + high + 3 * unit, start - 3 * unit, y + high + 3 * unit), still, sheet.halo, alpha);
  let x = start;
  let last = Number.NEGATIVE_INFINITY;
  shares.forEach((share, step) => {
    const to = x + (share / all) * room;
    const gap = step < shares.length - 1 ? 2.5 * unit : 0;
    surface.fill(polygon(x, y, to - gap, y, to - gap, y + high, x, y + high), still, scale.colours[step], alpha);
    if (step < scale.limits.length) {
      const text = write(scale.limits[step]);
      const half = surface.measure(text, size * 0.86, 560, true) / 2;
      // A number that would run into the one before is left out.
      if (to - half > last + 8 * unit) {
        surface.text(text, to - gap / 2, y + high + size, { size: size * 0.86, weight: 560, colour: sheet.ink, align: "center", halo: sheet.halo, haloWidth: 6 * unit, tabular: true, alpha });
        last = to + half;
      }
    }
    x = to;
  });
}

export type Runner = { readonly text: string; readonly first: boolean };
/** Both runners below each other, each with the colour of their marker. `end` puts them at the right edge. */
export function drawRunners(surface: Surface, { sheet }: Scene, { unit, margin }: Pick<Layout, "unit" | "margin">, top: number, end: boolean, runners: readonly [Runner, Runner], alpha = 1): void {
  const x = end ? surface.width - margin : margin;
  const inwards = end ? -unit : unit;
  const size = 30 * unit;
  runners.forEach(({ text, first }, line) => {
    const y = top + size + line * size * 1.42;
    surface.text(text, x + 34 * inwards, y, { size, weight: first ? 760 : 560, colour: sheet.ink, align: end ? "right" : "left", halo: sheet.halo, haloWidth: 8 * unit, tabular: true, alpha });
    surface.disc(x + 11 * inwards, y - size * 0.34, 12.5 * unit, sheet.halo, alpha);
    surface.disc(x + 11 * inwards, y - size * 0.34, 9.5 * unit, line ? sheet.rival : sheet.route, alpha);
  });
}

/** Who is ahead, in bold letters, and how many seconds the other one is behind. A time with a plus stands at the one who is behind, as in every list of results. */
function drawRace(surface: Surface, scene: Scene, layout: Layout, top: number, { ahead, seconds }: Standing, alpha: number): void {
  const { rival, words } = scene;
  if (!rival) return;
  const runner = (index: 0 | 1): Runner => (ahead && ahead !== index + 1 ? { text: `${rival.names[index]}  +${words.time(seconds)}`, first: false } : { text: rival.names[index], first: ahead > 0 });
  drawRunners(surface, scene, layout, top, isWide(surface) !== words.rtl, [runner(0), runner(1)], alpha);
}

/** The line of the profile between two shares of the way, drawn from `x` over `width`. */
export function ridgeCurve(heights: Float32Array, y: (height: number) => number, { x, width }: Pick<Box, "x" | "width">, from: number, to: number): number[] {
  const last = heights.length - 1;
  const at = (share: number) => y(ridgeAt(heights, share));
  const points: number[] = [x + from * width, at(from)];
  for (let index = Math.ceil(from * last + 1e-6); index < to * last; index += 1) points.push(x + (index / last) * width, y(heights[index]));
  points.push(x + to * width, at(to));
  return points;
}

function drawBand(surface: Surface, scene: Scene, layout: Layout, metres: number, race: Standing | null, finish: number): void {
  const { route, sheet, words, look } = scene;
  const { unit, margin, foot, peak, numbers, figures } = layout;
  const { width, height } = surface;
  const profile = look.profile && route.z !== null;
  if (!profile && !figures.length) return;
  const share = metres / route.length;
  const y = ridgeScale(route, words, foot, peak);
  const heights = profile ? ridgeLine(route, Math.min(480, Math.max(80, Math.round(width / (4 * unit))))) : null;
  // The marker has to be seen whole at the start and at the finish. Beyond them the ridge runs on level.
  const rail = { x: margin, width: width - margin * 2 };
  const place = (way: number): [number, number] => [rail.x + clamp(way / route.length) * rail.width, heights ? y(ridgeAt(heights, way / route.length)) : foot];
  const line = heights ? ridgeCurve(heights, y, rail, 0, 1) : [rail.x, foot, rail.x + rail.width, foot];
  const top = [0, line[1], ...line, width, line[line.length - 1]];
  surface.fill(polygon(...top, width, height, 0, height), still, sheet.ridge);
  if (heights) {
    // The way already walked shines on the ridge. What lies ahead is only its edge.
    surface.stroke(outline([Float32Array.from(top)], false), still, { colour: sheet.ridgeQuiet, width: 2 * unit, alpha: 0.55 });
    if (share > 0) {
      const walked = outline([Float32Array.from(ridgeCurve(heights, y, rail, 0, Math.max(share, 1e-4)))], false);
      surface.stroke(walked, still, { colour: sheet.casing, width: 11 * unit });
      surface.stroke(walked, still, { colour: sheet.route, width: 6.5 * unit });
    }
    for (const print of scene.prints) {
      const [x, at] = place(print.metres);
      const r = 6.5 * unit;
      surface.fill(polygon(x - r, at - r, x + r, at - r, x + r, at + r, x - r, at + r), still, sheet.ridgeInk);
    }
  } else {
    surface.stroke(outline([Float32Array.from([0, foot, width, foot])], false), still, { colour: sheet.ridgeQuiet, width: 3 * unit, alpha: 0.5 });
    if (share > 0) surface.stroke(outline([Float32Array.from([rail.x, foot, ...place(metres)])], false), still, { colour: sheet.route, width: 8 * unit });
  }
  // The profile belongs to the first one. The other stands at the same share of the way.
  if (scene.rival && race) drawMarker(surface, ...place((race.metres / scene.rival.route.length) * route.length), unit, sheet.rival, sheet.ridgeInk, 0.8);
  drawMarker(surface, ...place(metres), unit, sheet.route, sheet.ridgeInk, 0.9);
  if (!figures.length) return;
  const now = momentAt(route, metres);
  const ended = finish > 0.5;
  const read = (figure: Figure): [Reading, string] => {
    if (figure === "distance") return [words.distance(metres), figureNames.distance()];
    if (figure === "time") return [{ value: words.time(now.t ?? 0), unit: "" }, figureNames.time()];
    // At the end the picture sums up: all metres climbed, the mean of the rest.
    if (figure === "height") return ended ? [words.height(route.ascent ?? 0), t("Ascent")] : [words.height(now.z), figureNames.height()];
    if (figure === "heart") return [words.heart(ended ? meanOf(route, route.heart) : (now.heart ?? 0)), ended ? t("Average heart rate") : figureNames.heart()];
    const speed = ended ? route.length / (route.duration ?? 1) : (now.speed ?? 0);
    if (words.tempo === "pace") return [words.tempoOf(speed), ended ? t("Average pace") : t("Pace")];
    return [words.tempoOf(speed), ended ? t("Average speed") : t("Speed")];
  };
  const cell = (width - margin * 2) / figures.length;
  figures.forEach((figure, index) => {
    const [{ value, unit: name }, label] = read(figure);
    const column = words.rtl ? figures.length - 1 - index : index;
    const start = margin + column * cell;
    const align = words.rtl ? "right" : "left";
    let size = 60 * unit;
    let small = 30 * unit;
    const need = surface.measure(value, size, 760, true) + 10 * unit + surface.measure(name, small, 600);
    const squeeze = Math.min(1, (cell - 22 * unit) / need);
    size *= squeeze;
    small *= squeeze;
    const x = words.rtl ? start + cell : start;
    const base = numbers - 34 * unit;
    surface.text(value, x, base, { size, weight: 760, colour: sheet.ridgeInk, align, tabular: true });
    if (name) surface.text(name, x + (words.rtl ? -1 : 1) * (surface.measure(value, size, 760, true) + 9 * unit * squeeze), base, { size: small, weight: 600, colour: sheet.ridgeInk, align });
    let caption = 26 * unit;
    const long = surface.measure(label, caption, 520);
    if (long > cell - 18 * unit) caption *= (cell - 18 * unit) / long;
    surface.text(label, x, numbers, { size: caption, weight: 520, colour: sheet.ridgeQuiet, align, rtl: words.rtl });
  });
}

/** The mean over the whole way: every second counts the same, as on a watch. Without times it is every metre. */
export function meanOf(route: Route, values: Float32Array | null): number {
  if (!values) return 0;
  const along = route.t ?? route.d;
  let sum = 0;
  for (let at = 1; at < route.count; at += 1) sum += ((values[at] + values[at - 1]) / 2) * (along[at] - along[at - 1]);
  return sum / along[route.count - 1];
}

export type Prepared = {
  readonly layout: Layout;
  readonly whole: View;
  /** What stands at the top. Names that come too close to it fade out. */
  readonly heads?: Heads;
  /** The heights that can be read on the contour lines. Not worked out before somebody asks: there is no time for it while the map is being turned. */
  readonly levels: () => readonly Level[];
  /** Where the names stand, one for every sign: on the whole map, and where that is another place, when the camera is close. */
  readonly sides: readonly (Side | null)[];
  readonly nearSides?: readonly (Side | null)[];
  /** What the profile covers of the map. Names are gone before they run into its edge. */
  readonly ridge?: readonly Cover[];
  /** Where each photo comes to stand while the marker waits. */
  readonly cards?: readonly (Card | null)[];
};
/** The name of a place stays away from the title and what stands beside it. In the same line it would look like a part of it. */
export const clearOf = (heads: readonly Box[], unit: number): Box[] => heads.map((box) => around(box, 30 * unit, 7 * unit));
/** Photos may be anywhere between the margins and above the profile. */
const roomOf = (surface: Surface, { unit, margin, peak }: Layout, heads: Heads = {}): Room => ({ unit, wide: isWide(surface), heads: boxesOf(heads), box: { x: margin, y: margin, width: surface.width - margin * 2, height: Math.max(surface.height * 0.3, peak - margin * 1.4) } });

export function prepareFrame(surface: Surface, scene: Scene): Prepared {
  const layout = layoutOf(surface, scene);
  const whole = wholeView(scene, layout.free);
  // Here begins the profile.
  const band: Box = { x: 0, y: layout.peak, width: surface.width, height: surface.height };
  const heads = headsOf(surface, scene, layout.unit, layout.margin);
  const room = roomOf(surface, layout, heads);
  const way = scene.prints.length ? Array.from({ length: 160 }, (_, index) => spotOn(scene.route, scene.land, (scene.route.length * index) / 159)) : [];
  const cards = scene.prints.map((print) => {
    const view = viewAt(scene, layout.free, { metres: print.metres, close: 1 }, whole);
    return placeCard(print, view, way.map((place) => onScreen(view, place)), room, scene.look.camera === "follow");
  });
  const sides = placeNames(surface, scene, whole, layout, { avoid: [...clearOf(boxesOf(heads), layout.unit), band] });
  const nearSides = placeNamesNear(surface, scene, whole, layout, sides);
  return { layout, whole, heads, cards, sides, nearSides, ridge: ridgeCovers(surface, scene, layout), levels: once(() => levelsFor(surface, scene, whole, layout, sides, [...boxesOf(heads), band], nearSides)) };
}

/** The mountain at the lower edge as a row of columns, each as high as the ridge is there. */
function ridgeCovers(surface: Surface, { route, look, words }: Scene, { unit, margin, foot, peak, figures }: Layout): Cover[] {
  const profile = look.profile && route.z !== null;
  if (!profile && !figures.length) return [];
  const count = profile ? 24 : 1;
  const heights = profile ? ridgeLine(route, 97) : null;
  const y = ridgeScale(route, words, foot, peak);
  const wide = surface.width / count;
  const share = (x: number) => clamp((x - margin) / (surface.width - margin * 2));
  return Array.from({ length: count }, (_, index): Cover => {
    const reach = [0, 0.25, 0.5, 0.75, 1].map((part) => share((index + part) * wide));
    const top = (heights ? Math.min(...reach.map((at) => y(ridgeAt(heights, at)))) : foot) - 14 * unit;
    return { box: { x: index * wide, y: top, width: wide, height: surface.height * 2 }, share: 1, depth: 16 };
  });
}

/** The view of one moment. The camera follows the marker, and glides aside for a photo. */
export function viewOf(scene: Scene, tick: Tick, { layout, whole, cards }: Prepared): View {
  const view = viewAt(scene, layout.free, tick, whole);
  const [dx, dy] = aside(scene, tick, cards);
  return dx || dy ? { ...view, left: view.left + dx, top: view.top + dy } : view;
}

/** For maps that are a part of the page and not a whole picture. */
export type Bare = {
  /** Where the route may be. */
  readonly box: Box;
  /** One for writing made for a picture 1000 pixels across. */
  readonly unit: number;
  /** What no name may cover. */
  readonly avoid?: readonly Box[];
  /** Shows this place, and so many metres from the left to the right edge of the box, instead of the whole route. */
  readonly at?: { readonly x: number; readonly y: number; readonly across: number };
};
export function prepareBare(surface: Surface, scene: Scene, { box: free, unit, avoid = [], at }: Bare, before?: readonly (Side | null)[]): Prepared {
  const whole = at ? aim(scene.pose, free.width / at.across, { x: at.x, y: at.y, z: scene.pose.base }, free.x + free.width / 2, free.y + free.height / 2) : wholeView(scene, free);
  const { height } = surface;
  const layout: Layout = { unit, letters: 1, free, margin: 0, peak: height, foot: height, numbers: height, figures: [] };
  const sides = placeNames(surface, scene, whole, layout, { avoid, strict: true, before });
  return { layout, whole, sides, levels: once(() => levelsFor(surface, scene, whole, layout, sides, avoid)) };
}

const raceAt = ({ route, rival }: Scene, metres: number): Standing | null => rival && standing(route, rival.route, metres);

export type Frame = {
  readonly scene: Scene;
  readonly tick: Tick;
  readonly prepared: Prepared;
  readonly paintLand?: (surface: Surface, view: View) => void;
  /** Brings the parts of the route in this step of the colours forward. */
  readonly focus?: number | null;
  /** False for a picture of the finished route. */
  readonly marker?: boolean;
  /** The map is being turned. Its small print comes back when it rests. */
  readonly moving?: boolean;
};

/** The land with everything that lies on it. Returns the view it was drawn with. */
export function drawMap(surface: Surface, frame: Frame): View {
  const view = viewOf(frame.scene, frame.tick, frame.prepared);
  paintMap(surface, frame, view, []);
  return view;
}

function paintMap(surface: Surface, { scene, tick, prepared, paintLand, focus = null, marker = true, moving = false }: Frame, view: View, covers: readonly Cover[]): void {
  const { layout, sides, nearSides, levels } = prepared;
  const { unit } = layout;
  const { look, sheet } = scene;
  if (paintLand) paintLand(surface, view);
  else drawLand(surface, scene.land, view, sheet, { unit, lines: look.lines });
  if (!moving) drawLevels(surface, scene, view, unit, levels(), tick.close, covers);
  const race = raceAt(scene, tick.metres);
  drawRoute(surface, scene, view, tick.metres, unit, race?.metres, focus);
  if (look.marks) drawMarks(surface, scene, view, unit);
  if (look.places) drawSigns(surface, scene, view, layout, { far: sides, near: nearSides, close: look.camera === "follow" ? tick.close : 0 }, covers);
  const passed = 260 / Math.max(1, scene.route.length / 40);
  drawPins(surface, scene, view, tick.metres, unit, tick.pause?.index ?? null, (index) => soft((tick.metres - scene.prints[index].metres) / passed + (tick.pause ? 1 : 0) + tick.finish));
  if (!marker) return;
  if (scene.rival && race) {
    const [rx, ry] = onScreen(view, spotOn(scene.rival.route, scene.land, race.metres));
    drawMarker(surface, rx, ry, unit, sheet.rival, sheet.casing, 0.85);
  }
  const [x, y] = onScreen(view, spotOn(scene.route, scene.land, tick.metres));
  drawMarker(surface, x, y, unit, sheet.route, sheet.casing);
}

export function drawFrame(surface: Surface, frame: Frame): void {
  const { scene, tick, prepared } = frame;
  const { layout, heads = {}, cards, ridge = [] } = prepared;
  const { unit } = layout;
  const view = viewOf(scene, tick, prepared);
  const race = raceAt(scene, tick.metres);
  const shown: Shown | null = shownAt(scene, tick, view, cards, roomOf(surface, layout, heads));
  // A title under a photo cannot be read. It comes back when the photo is gone.
  const alpha = shown && boxesOf(heads).some((head) => overlap(head, shown.box)) ? 1 - shown.grow : 1;
  paintMap(surface, frame, view, [...ridge, ...boxesOf(heads).map((box) => ({ box, share: 1, depth: 26 })), ...(shown ? [{ box: shown.box, share: shown.grow, depth: 8 }] : [])]);
  if (alpha > 0.01) {
    drawTitle(surface, scene, layout, alpha);
    if (heads.legend) drawLegend(surface, scene, layout, heads.legend.y, alpha);
    if (heads.race && race) drawRace(surface, scene, layout, heads.race.y, race, alpha);
  }
  drawBand(surface, scene, layout, tick.metres, race, tick.finish);
  if (shown) drawPrint(surface, shown, unit, "#1e3b2f");
}
