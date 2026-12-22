// One picture of the film: land, way, photos, and on top the title, the legend
// and the profile with the numbers in it.
import { t } from "@/i18n";
import { aim, type Box, onScreen, type View } from "./camera";
import type { Tick } from "./clock";
import { converter, type Measure } from "./colour";
import { drawLand } from "./draw-land";
import { drawMarker, drawMarks, drawPins, drawPrint, drawRoute, drawSigns, placeNames, type Side } from "./draw-route";
import { clamp, mix, soft } from "./numbers";
import { metresAfter, momentAt, type Route } from "./route";
import { type Figure, type Scene, spotOn, viewAt, wholeView } from "./scene";
import { outline, polygon, still, type Surface } from "./surface";
import type { Reading, Words } from "./words";

export type Layout = {
  /** One for a picture 1000 pixels across its shorter side. */
  readonly unit: number;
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

export const figureNames: Record<Figure, () => string> = {
  distance: () => t("Distance"),
  height: () => t("Height"),
  tempo: () => t("Pace"),
  heart: () => t("Heart rate"),
  time: () => t("Time"),
};
export const measureNames: Record<Measure, () => string> = {
  slope: () => t("Slope"),
  speed: () => t("Speed"),
  height: () => t("Height"),
  heart: () => t("Heart rate"),
};

/** The numbers this route can show. */
export const knownFigures = (route: Route, wanted: readonly Figure[]): Figure[] =>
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

const headRoom = (surface: Surface, wide: boolean, margin: number, right: boolean) => (surface.width - margin * 2) * (wide && right ? 0.6 : 1);

export function layoutOf(surface: Surface, scene: Pick<Scene, "look" | "route" | "title" | "note" | "scale" | "rival">): Layout {
  const { width, height } = surface;
  const { look, route } = scene;
  const unit = Math.min(width, height) / 1000;
  const wide = width > height * 1.2;
  const tall = height > width * 1.6;
  const margin = (wide ? 58 : 62) * unit;
  const figures = knownFigures(route, look.figures);
  const profile = look.profile && route.z !== null;
  // Apps that play tall films cover their lower edge with buttons. The numbers stay above them.
  const covered = (tall ? 170 : wide ? 34 : 44) * unit;
  const numbers = height - covered;
  const foot = figures.length ? numbers - 104 * unit : height - (tall ? 150 : 40) * unit;
  const peak = profile ? foot - (wide ? 128 : tall ? 190 : 150) * unit : foot;
  const block = titleBlock(surface, scene.title, headRoom(surface, wide, margin, Boolean(scene.scale && look.legend) || Boolean(scene.rival)), unit);
  let top = margin + block.lines.length * block.size * 1.02 + (scene.note ? 44 * unit : 0) + (block.lines.length || scene.note ? 26 * unit : 0);
  if (!wide && scene.scale && look.legend) top += 84 * unit;
  if (!wide && scene.rival) top += 92 * unit;
  const lower = profile ? mix(foot, peak, 0.85) - 20 * unit : figures.length ? foot - 12 * unit : height - margin;
  return { unit, margin, free: { x: margin + 14 * unit, y: top, width: width - margin * 2 - 28 * unit, height: Math.max(height * 0.2, lower - top) }, foot, peak, numbers, figures };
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
  const least = words.units === "km" ? 60 : 200 * 0.3048;
  const range = Math.max((route.high ?? 0) - low, least);
  return (height) => mix(foot, peak, 0.12 + (0.88 * (height - low)) / range);
}

function titleBox(surface: Surface, scene: Scene, { unit, margin }: Layout): Box | undefined {
  const { title, note, words } = scene;
  const block = titleBlock(surface, title, headRoom(surface, surface.width > surface.height * 1.2, margin, Boolean(scene.scale && scene.look.legend) || Boolean(scene.rival)), unit);
  if (!block.lines.length && !note.trim()) return undefined;
  const width = Math.max(...block.lines.map((line) => surface.measure(line, block.size, 800)), note.trim() ? surface.measure(note.trim(), 31 * unit, 560) : 0);
  const height = block.lines.length * block.size * 1.02 + (note.trim() ? 44 * unit : 0);
  return { x: words.rtl ? surface.width - margin - width : margin, y: margin, width, height };
}

function drawTitle(surface: Surface, scene: Scene, { unit, margin }: Layout): number {
  const { sheet, title, note, words } = scene;
  const wide = surface.width > surface.height * 1.2;
  const block = titleBlock(surface, title, headRoom(surface, wide, margin, Boolean(scene.scale && scene.look.legend) || Boolean(scene.rival)), unit);
  const x = words.rtl ? surface.width - margin : margin;
  const align = words.rtl ? "right" : "left";
  let y = margin;
  for (const line of block.lines) {
    y += block.size * 0.86;
    surface.text(line, x, y, { size: block.size, weight: 800, colour: sheet.ink, align, halo: sheet.halo, haloWidth: 12 * unit, rtl: words.rtl });
    y += block.size * 0.16;
  }
  if (note.trim()) {
    y += (block.lines.length ? 34 : 28) * unit;
    surface.text(note.trim(), x, y, { size: 31 * unit, weight: 560, colour: sheet.ink, align, halo: sheet.halo, haloWidth: 9 * unit, rtl: words.rtl });
    y += 10 * unit;
  }
  return y;
}

/** How the colours of the line are to be read. Each step is as wide as its share of the way. */
export function drawLegend(surface: Surface, scene: Scene, { unit, margin }: Pick<Layout, "unit" | "margin">, top: number): number {
  const { scale, sheet, words, route } = scene;
  if (!scale) return top;
  const wide = surface.width > surface.height * 1.2;
  const room = wide ? 400 * unit : surface.width - margin * 2;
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
  surface.text(name, words.rtl ? start + room : start, top + size, { size, weight: 680, colour: sheet.ink, align: words.rtl ? "right" : "left", halo: sheet.halo, haloWidth: 7 * unit, rtl: words.rtl });
  surface.text(unitText, words.rtl ? start : start + room, top + size, { size, weight: 560, colour: sheet.ink, align: words.rtl ? "left" : "right", halo: sheet.halo, haloWidth: 7 * unit });
  const y = top + size + 13 * unit;
  const high = 15 * unit;
  // Every step keeps room for its colour, even when it is rare.
  const least = 0.07;
  const shares = scale.metres.map((metres) => Math.max(least, metres / route.length));
  const all = shares.reduce((sum, share) => sum + share, 0);
  surface.fill(polygon(start - 3 * unit, y - 3 * unit, start + room + 3 * unit, y - 3 * unit, start + room + 3 * unit, y + high + 3 * unit, start - 3 * unit, y + high + 3 * unit), still, sheet.halo);
  let x = start;
  let last = Number.NEGATIVE_INFINITY;
  shares.forEach((share, step) => {
    const to = x + (share / all) * room;
    const gap = step < shares.length - 1 ? 2.5 * unit : 0;
    surface.fill(polygon(x, y, to - gap, y, to - gap, y + high, x, y + high), still, scale.colours[step]);
    if (step < scale.limits.length) {
      const text = write(scale.limits[step]);
      const half = surface.measure(text, size * 0.86, 560, true) / 2;
      // A number that would run into the one before is left out.
      if (to - half > last + 8 * unit) {
        surface.text(text, to - gap / 2, y + high + size, { size: size * 0.86, weight: 560, colour: sheet.ink, align: "center", halo: sheet.halo, haloWidth: 6 * unit, tabular: true });
        last = to + half;
      }
    }
    x = to;
  });
  return y + high + size + 14 * unit;
}

/** Who is ahead, and by how much. */
export function raceGap(own: Route, other: Route, metres: number, rivalMetres: number): { ahead: 0 | 1 | 2; seconds: number; metres: number } {
  const gap = metres - rivalMetres;
  if (Math.abs(gap) < 5) return { ahead: 0, seconds: 0, metres: 0 };
  // How long the one behind still needs to get to where the one in front is now.
  const behind = gap > 0 ? other : own;
  const now = momentAt(behind, gap > 0 ? rivalMetres : metres).t ?? 0;
  const then = momentAt(behind, gap > 0 ? metres : rivalMetres).t ?? 0;
  return { ahead: gap > 0 ? 1 : 2, seconds: Math.max(0, then - now), metres: Math.abs(gap) };
}

function drawRace(surface: Surface, scene: Scene, { unit, margin }: Layout, top: number, metres: number, rivalMetres: number): void {
  const { rival, sheet, words, route } = scene;
  if (!rival) return;
  const { ahead, seconds } = raceGap(route, rival.route, metres, rivalMetres);
  const wide = surface.width > surface.height * 1.2;
  const end = wide !== words.rtl;
  const x = end ? surface.width - margin : margin;
  const align = end ? "right" : "left";
  const size = 30 * unit;
  [
    { name: rival.names[0], colour: sheet.route, first: ahead === 1 },
    { name: rival.names[1], colour: sheet.rival, first: ahead === 2 },
  ].forEach(({ name, colour, first }, line) => {
    const y = top + size + line * size * 1.42;
    const text = first ? `${name}  +${words.time(seconds)}` : name;
    surface.text(text, end ? x - 34 * unit : x + 34 * unit, y, { size, weight: first ? 760 : 560, colour: sheet.ink, align, halo: sheet.halo, haloWidth: 8 * unit, tabular: true });
    surface.disc(end ? x - 11 * unit : x + 11 * unit, y - size * 0.34, 12.5 * unit, sheet.halo);
    surface.disc(end ? x - 11 * unit : x + 11 * unit, y - size * 0.34, 9.5 * unit, colour);
  });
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

function drawBand(surface: Surface, scene: Scene, layout: Layout, metres: number, rivalMetres: number, finish: number): void {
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
  if (scene.rival) drawMarker(surface, ...place(rivalMetres), unit, sheet.rival, sheet.ridgeInk, 0.8);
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
    let caption = 23 * unit;
    const long = surface.measure(label, caption, 520);
    if (long > cell - 18 * unit) caption *= (cell - 18 * unit) / long;
    surface.text(label, x, numbers, { size: caption, weight: 520, colour: sheet.ridgeQuiet, align, rtl: words.rtl });
  });
}

export function meanOf(route: Route, values: Float32Array | null): number {
  if (!values) return 0;
  let sum = 0;
  for (let at = 1; at < route.count; at += 1) sum += ((values[at] + values[at - 1]) / 2) * (route.d[at] - route.d[at - 1]);
  return sum / route.length;
}

export type Prepared = {
  readonly layout: Layout;
  readonly whole: View;
  /** Where the title stands. Names that come too close to it fade out. */
  readonly heading?: Box;
  /** Where the names stand, one for every sign. */
  readonly sides: readonly (Side | null)[];
};
export function prepareFrame(surface: Surface, scene: Scene): Prepared {
  const layout = layoutOf(surface, scene);
  const whole = wholeView(scene, layout.free);
  // The title and what stands beside it. Below the free part begins the profile.
  const head: Box = { x: 0, y: 0, width: surface.width, height: Math.max(0, layout.free.y - 12 * layout.unit) };
  const band: Box = { x: 0, y: layout.peak, width: surface.width, height: surface.height };
  return { layout, whole, heading: titleBox(surface, scene, layout), sides: placeNames(surface, scene, whole, layout.unit, [head, band]) };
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
  return { layout: { unit, free, margin: 0, peak: height, foot: height, numbers: height, figures: [] }, whole, sides: placeNames(surface, scene, whole, unit, avoid, true, before) };
}

/** Where the other one is in a race when the first has come this far. */
export function rivalAt(scene: Scene, metres: number): number {
  if (!scene.rival) return 0;
  const time = momentAt(scene.route, metres).t;
  // Two planned routes have no times. They are walked side by side.
  return time === null || !scene.rival.route.duration ? (metres / scene.route.length) * scene.rival.route.length : metresAfter(scene.rival.route, time);
}

export type Frame = {
  readonly scene: Scene;
  readonly tick: Tick;
  readonly prepared: Prepared;
  readonly paintLand?: (surface: Surface, view: View) => void;
  /** Brings the parts of the route in this step of the colours forward. */
  readonly focus?: number | null;
  /** False for a picture of the finished route. */
  readonly marker?: boolean;
};

/** The land with everything that lies on it. Returns the view it was drawn with. */
export function drawMap(surface: Surface, { scene, tick, prepared, paintLand, focus = null, marker = true }: Frame): View {
  const { layout, whole, sides, heading } = prepared;
  const { unit, free } = layout;
  const { look, sheet } = scene;
  const view = viewAt(scene, free, tick, whole);
  if (paintLand) paintLand(surface, view);
  else drawLand(surface, scene.land, view, sheet, { unit, lines: look.lines, heights: look.lines });
  // The other one runs on after the first has arrived.
  const other = rivalAt(scene, tick.metres);
  drawRoute(surface, scene, view, tick.metres, unit, other, focus);
  if (look.marks) drawMarks(surface, scene, view, unit);
  if (look.places) drawSigns(surface, scene, view, unit, sides, heading);
  const passed = 260 / Math.max(1, scene.route.length / 40);
  drawPins(surface, scene, view, tick.metres, unit, tick.pause?.index ?? null, (index) => soft((tick.metres - scene.prints[index].metres) / passed + (tick.pause ? 1 : 0) + tick.finish));
  if (!marker) return view;
  if (scene.rival) {
    const [rx, ry] = onScreen(view, spotOn(scene.rival.route, scene.land, other));
    drawMarker(surface, rx, ry, unit, sheet.rival, sheet.casing, 0.85);
  }
  const [x, y] = onScreen(view, spotOn(scene.route, scene.land, tick.metres));
  drawMarker(surface, x, y, unit, sheet.route, sheet.casing);
  return view;
}

export function drawFrame(surface: Surface, frame: Frame): void {
  const { scene, tick, prepared } = frame;
  const { layout } = prepared;
  const { unit } = layout;
  const { look } = scene;
  const view = drawMap(surface, frame);
  const other = rivalAt(scene, tick.metres);
  let top = drawTitle(surface, scene, layout);
  const wide = surface.width > surface.height * 1.2;
  if (wide) top = layout.margin;
  else top += 22 * unit;
  if (scene.scale && look.legend) top = drawLegend(surface, scene, layout, top) + 12 * unit;
  if (scene.rival) drawRace(surface, scene, layout, top, tick.metres, other);
  drawBand(surface, scene, layout, tick.metres, other, tick.finish);
  if (tick.pause) {
    const print = scene.prints[tick.pause.index];
    if (print) drawPrint(surface, print, tick.pause.index, view, { x: layout.margin, y: layout.margin, width: surface.width - layout.margin * 2, height: Math.max(surface.height * 0.3, layout.peak - layout.margin * 1.4) }, tick.pause, unit, "#1e3b2f");
  }
}
