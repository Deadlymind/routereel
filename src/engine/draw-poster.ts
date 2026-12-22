// The poster: the map above, and below it a mountain of ink that carries the
// name of the tour and what it came to.
import { t } from "@/i18n";
import { type Box, onScreen, type View } from "./camera";
import type { Tick } from "./clock";
import { type Block, drawLegend, drawMap, drawRunners, halved, legendSize, type Prepared, ridgeCurve, ridgeLine, ridgeScale, meanOf, type Runner } from "./draw-frame";
import { levelsFor } from "./draw-levels";
import { overlap, pinBox } from "./draw-photos";
import { placeNames } from "./draw-route";
import { farOf, metresPerFoot, mix, once } from "./numbers";
import { type Scene, spotOn, wholeView } from "./scene";
import { outline, polygon, still, type Surface } from "./surface";
import type { Reading } from "./words";

export type Total = { readonly reading: Reading; readonly label: string };

/** What the whole way came to. The numbers chosen for the film decide what is listed. */
function totalsOf({ route, words, look }: Pick<Scene, "route" | "words" | "look">): Total[] {
  const all: Total[] = [];
  const has = (figure: (typeof look.figures)[number]) => look.figures.includes(figure);
  if (has("distance")) all.push({ reading: words.distance(route.length, 1), label: t("Distance") });
  if (has("height") && route.ascent !== null && route.high !== null) all.push({ reading: words.height(route.ascent), label: t("Ascent") }, { reading: words.height(route.high), label: t("High point") });
  if (has("time") && route.duration) all.push({ reading: { value: words.time(route.duration), unit: "" }, label: t("Time") });
  if (has("tempo") && route.duration) all.push({ reading: words.tempoOf(route.length / route.duration), label: words.tempo === "pace" ? t("Average pace") : t("Average speed") });
  if (has("heart") && route.heart) all.push({ reading: words.heart(meanOf(route, route.heart)), label: t("Average heart rate") });
  return all;
}

/** Where the numbers stand, seen from the edge at which reading begins, and how large they are. */
export type Row = { readonly share: number; readonly at: readonly number[]; readonly wide: readonly number[] };
const figure = { value: 58, unit: 29, gap: 9, label: 23 };
/** All numbers get the same size. One row is spread from margin to margin, several rows stand in columns. */
export function rowOf(surface: Surface, totals: readonly Total[], columns: number, room: number, unit: number): Row {
  const gap = 38 * unit;
  const natural = totals.map(({ reading: { value, unit: name }, label }) => {
    const number = surface.measure(value, figure.value * unit, 760, true) + (name ? figure.gap * unit + surface.measure(name, figure.unit * unit, 600) : 0);
    // Some languages need a long word where English says "Ascent". It may shrink a little before the numbers do.
    return Math.max(number, surface.measure(label, figure.label * unit, 520) * 0.8);
  });
  if (totals.length > columns) {
    const cell = room / columns;
    return { share: Math.min(1, ...natural.map((long) => (cell - gap) / long)), at: totals.map((_, index) => (index % columns) * cell), wide: totals.map(() => cell - gap) };
  }
  const all = natural.reduce((sum, long) => sum + long, 0);
  const share = Math.min(1, (room - gap * (totals.length - 1)) / (all || 1));
  const free = totals.length > 1 ? (room - all * share) / (totals.length - 1) : 0;
  const at: number[] = [];
  let next = 0;
  for (const long of natural) {
    at.push(next);
    next += long * share + free;
  }
  return { share, at, wide: natural.map((long) => long * share) };
}

export type PosterPlan = Prepared & {
  readonly title: Block;
  /** The line on which the last line of the title stands, and the note under it. */
  readonly titleAt: number;
  readonly noteAt: number;
  readonly note: string;
  readonly totals: readonly Total[];
  readonly columns: number;
  readonly row: Row;
  readonly numbersFrom: number;
  readonly numbersRoom: number;
  readonly bar: { readonly x: number; readonly y: number; readonly metres: number; readonly text: string } | null;
  /** The two of a race with their times, and where they are listed. */
  readonly race: { readonly top: number; readonly runners: readonly [Runner, Runner] } | null;
};

/** Who needed how long. */
function resultOf({ route, rival, words }: Scene): readonly [Runner, Runner] | null {
  if (!rival) return null;
  const own = route.duration ?? Number.POSITIVE_INFINITY;
  const other = rival.route.duration ?? Number.POSITIVE_INFINITY;
  const runner = (name: string, time: number, against: number): Runner => ({ text: Number.isFinite(time) ? `${name}  ${words.time(time)}` : name, first: time < against });
  return [runner(rival.names[0], own, other), runner(rival.names[1], other, own)];
}

/** As large as the room allows, in one line or in two. */
function bigTitle(surface: Surface, text: string, room: number, most: number, least: number): Block {
  const words = text.trim();
  if (!words) return { lines: [], size: 0 };
  const sizeOf = (line: string) => (room / (surface.measure(line, 100, 800) || 1)) * 100;
  const one = Math.min(most, sizeOf(words));
  if (one >= least) return { lines: [words], size: one };
  const lines = halved(surface, words, 800).filter(Boolean);
  return { lines, size: Math.min(most, ...lines.map(sizeOf)) };
}

const rowTall = 122;
export function planPoster(surface: Surface, scene: Scene): PosterPlan {
  const { width, height } = surface;
  const { look, route, words } = scene;
  const unit = Math.min(width, height) / 1000;
  const lying = width > height * 1.1;
  const margin = (lying ? 62 : 70) * unit;
  const room = width - margin * 2;
  const totals = totalsOf(scene);
  const note = scene.note.trim();
  const profile = look.profile && route.z !== null;

  // From the lower edge up: numbers, note, title, and on top of them the ridge.
  const columns = lying ? Math.max(1, totals.length > 4 ? Math.ceil(totals.length / 2) : totals.length) : Math.max(1, totals.length > 4 ? 3 : totals.length);
  const rows = Math.ceil(totals.length / columns);
  const numbersTall = rows ? rows * rowTall * unit - 26 * unit : 0;
  const numbersRoom = lying ? room * (totals.length > 2 ? 0.5 : 0.36) : room;
  const titleRoom = lying ? room - (totals.length ? numbersRoom + 60 * unit : 0) : room;
  const title = bigTitle(surface, scene.title, titleRoom, (lying ? 132 : 190) * unit, (lying ? 62 : 86) * unit);
  const bottom = height - margin;
  const noteAt = lying || !rows ? bottom : bottom - numbersTall - 46 * unit;
  const titleAt = note ? noteAt - 62 * unit : lying || !rows ? bottom : bottom - numbersTall - 54 * unit;
  const titleTop = title.lines.length ? titleAt - (title.lines.length - 1) * title.size * 0.98 - title.size * 0.72 : note ? noteAt - 30 * unit : titleAt;
  const numbersTop = rows ? bottom - numbersTall : height;
  const foot = Math.min(titleTop, numbersTop, height - margin * 0.7) - (lying ? 44 : 58) * unit;
  const peak = profile ? foot - (lying ? 120 : 168) * unit : foot;

  // On a poster that lies on its side the runners stand across from the legend, else below it.
  const legend = scene.scale && look.legend ? (legendSize.tall + 16) * unit : 0;
  const runners = resultOf(scene);
  const race = runners && { top: margin + (lying ? 0 : legend), runners };
  const heads: Box[] = [];
  if (legend) heads.push({ x: lying && !words.rtl ? width - margin - legendSize.wide * unit : margin, y: margin, width: lying ? legendSize.wide * unit : room, height: legendSize.tall * unit });
  if (race) {
    const wide = 34 * unit + Math.max(...race.runners.map(({ text }) => surface.measure(text, 30 * unit, 760, true)));
    heads.push({ x: words.rtl ? width - margin - wide : margin, y: race.top, width: wide, height: 80 * unit });
  }
  const start = Math.max(margin + legend, race ? race.top + 96 * unit : 0);
  const ridge = ridgeScale(route, words, foot, peak);
  const heights = profile ? ridgeLine(route, 80) : null;
  /** The upper edge of the ridge between two places on the picture. */
  const edge = (from: number, to: number) => {
    if (!heights) return foot;
    const first = Math.max(0, Math.floor((from / width) * 79));
    return ridge(Math.max(...heights.subarray(first, Math.min(80, Math.ceil((to / width) * 79) + 1))));
  };
  // The map comes down as far as the way stays clear of the ridge, and begins where no photo covers what stands at the top.
  let top = start;
  let low = profile ? mix(foot, peak, 0.45) : foot - margin * 0.3;
  const between = (): Box => ({ x: margin, y: top, width: room, height: Math.max(height * 0.2, low - top) });
  let free = between();
  let whole = wholeView(scene, free);
  const covered = () =>
    scene.prints.some((print) => {
      const box = pinBox(whole, print, unit, 9);
      return heads.some((head) => overlap(head, box));
    });
  const clear = () => {
    for (let index = 0; index <= 160; index += 1) {
      const [x, y] = onScreen(whole, spotOn(route, scene.land, (route.length * index) / 160));
      if (y + 24 * unit > edge(x - 12 * unit, x + 12 * unit)) return false;
    }
    return true;
  };
  for (;;) {
    if (low > peak - 24 * unit && !clear()) low -= 10 * unit;
    else if (top < start + 90 * unit && covered()) top += 10 * unit;
    else break;
    free = between();
    whole = wholeView(scene, free);
  }

  // The bar with the scale stands where the ridge is low.
  const far = farOf(words.units);
  const lengths = [...(words.units === "km" ? [50, 100, 200, 500] : [200, 500, 1000, 2000].map((feet) => feet * metresPerFoot)), ...[1, 2, 5, 10, 20, 50, 100, 200, 500].map((step) => step * far)];
  const metres = lengths.reverse().find((one) => one * whole.scale <= 210 * unit) ?? 0;
  const long = metres * whole.scale;
  const text = metres >= far ? words.join(words.distance(metres, 0)) : words.join(words.short(metres));
  const way = Array.from({ length: 161 }, (_, index) => onScreen(whole, spotOn(route, scene.land, (route.length * index) / 160)));
  const vacant = (x: number, y: number) => !way.some(([wx, wy]) => wx > x - 24 * unit && wx < x + long + 24 * unit && wy > y - 58 * unit && wy < y + 30 * unit);
  const places = [width - margin - long, margin].map((x) => ({ x, y: edge(x, x + long) - 32 * unit })).sort((a, b) => b.y - a.y);
  const at = metres > 0 ? places.find(({ x, y }) => vacant(x, y)) : undefined;
  const bar = at ? { ...at, metres, text } : null;
  const barBox: Box[] = bar ? [{ x: bar.x - 20 * unit, y: bar.y - 44 * unit, width: long + 40 * unit, height: 80 * unit }] : [];
  const lower: Box = { x: 0, y: mix(foot, peak, 0.8), width, height };
  const sides = placeNames(surface, scene, whole, { unit, letters: 1 }, [{ x: 0, y: 0, width, height: start - 12 * unit }, lower, ...barBox]);
  return { layout: { unit, letters: 1, margin, free, foot, peak, numbers: bottom, figures: [] }, whole, sides, levels: once(() => levelsFor(surface, scene, whole, { unit, letters: 1 }, sides, [...heads, lower, ...barBox])), title, titleAt, noteAt, note, totals, columns, row: rowOf(surface, totals, columns, numbersRoom, unit), numbersFrom: lying ? width - margin - numbersRoom : margin, numbersRoom, bar, race };
}

const done = (route: Scene["route"]): Tick => ({ metres: route.length, pause: null, close: 0, finish: 1, begin: 1 });

/** Four pieces, dark and light in turn, and where north is when the map is turned. */
function drawBar(surface: Surface, { sheet, pose }: Scene, { bar, whole, layout: { unit } }: PosterPlan): void {
  if (!bar) return;
  const long = (bar.metres * whole.scale) / 4;
  const high = 9 * unit;
  const rim = 3 * unit;
  surface.fill(polygon(bar.x - rim, bar.y - rim, bar.x + long * 4 + rim, bar.y - rim, bar.x + long * 4 + rim, bar.y + high + rim, bar.x - rim, bar.y + high + rim), still, sheet.halo);
  surface.fill(polygon(bar.x - rim / 2, bar.y - rim / 2, bar.x + long * 4 + rim / 2, bar.y - rim / 2, bar.x + long * 4 + rim / 2, bar.y + high + rim / 2, bar.x - rim / 2, bar.y + high + rim / 2), still, sheet.ink);
  for (const piece of [1, 3]) surface.fill(polygon(bar.x + long * piece, bar.y + rim / 2, bar.x + long * (piece + 1), bar.y + rim / 2, bar.x + long * (piece + 1), bar.y + high - rim / 2, bar.x + long * piece, bar.y + high - rim / 2), still, sheet.halo);
  surface.text(bar.text, bar.x + long * 2, bar.y - 12 * unit, { size: 22 * unit, weight: 640, colour: sheet.ink, align: "center", halo: sheet.halo, haloWidth: 7 * unit });
  if (Math.abs(pose.turn) < 0.03) return;
  const flat: View = { ...whole, left: 0, top: 0, tilt: Math.min(whole.tilt, 0.6) };
  const [nx, ny] = onScreen(flat, { x: 0, y: -1, z: whole.base });
  const size = Math.hypot(nx, ny) || 1;
  const [ux, uy] = [nx / size, ny / size];
  const cx = bar.x + (bar.x > surface.width / 2 ? -44 * unit : long * 4 + 44 * unit);
  const cy = bar.y - 6 * unit;
  const tip = 26 * unit;
  const arrow = (grow: number) => polygon(cx + ux * (tip + grow), cy + uy * (tip + grow), cx - uy * (9 * unit + grow) - ux * (tip * 0.6 + grow), cy + ux * (9 * unit + grow) - uy * (tip * 0.6 + grow), cx - ux * tip * 0.28, cy - uy * tip * 0.28, cx + uy * (9 * unit + grow) - ux * (tip * 0.6 + grow), cy - ux * (9 * unit + grow) - uy * (tip * 0.6 + grow));
  surface.fill(arrow(4 * unit), still, sheet.halo);
  surface.fill(arrow(0), still, sheet.ink);
}

export type PosterFrame = { readonly scene: Scene; readonly plan: PosterPlan; readonly paintLand?: (surface: Surface, view: View) => void; readonly focus?: number | null };
export function drawPoster(surface: Surface, { scene, plan, paintLand, focus }: PosterFrame): void {
  const { route, sheet, words, look } = scene;
  const { layout, title, titleAt, note, noteAt, totals, columns, row, numbersFrom, numbersRoom, race } = plan;
  const { unit, margin, foot, peak } = layout;
  const { width, height } = surface;
  drawMap(surface, { scene, tick: done(route), prepared: plan, paintLand, focus, marker: false });
  if (scene.scale && look.legend) drawLegend(surface, scene, { unit, margin }, margin);
  if (race) drawRunners(surface, scene, layout, race.top, words.rtl, race.runners);
  drawBar(surface, scene, plan);

  const profile = look.profile && route.z !== null;
  const line = profile ? ridgeCurve(ridgeLine(route, Math.min(520, Math.max(90, Math.round(width / (4 * unit))))), ridgeScale(route, words, foot, peak), { x: 0, width }, 0, 1) : [0, foot, width, foot];
  surface.fill(polygon(...line, width, height, 0, height), still, sheet.ridge);
  if (profile) {
    const edge = outline([Float32Array.from(line)], false);
    surface.stroke(edge, still, { colour: sheet.casing, width: 13 * unit, cap: "butt" });
    surface.stroke(edge, still, { colour: sheet.route, width: 7.5 * unit, cap: "butt" });
  }

  const start = words.rtl ? width - margin : margin;
  const align = words.rtl ? "right" : "left";
  title.lines.forEach((text, index) => {
    surface.text(text, start, titleAt - (title.lines.length - 1 - index) * title.size * 0.98, { size: title.size, weight: 800, colour: sheet.ridgeInk, align, rtl: words.rtl });
  });
  if (note) {
    const most = width > height * 1.1 && totals.length ? numbersFrom - margin - 60 * unit : width - margin * 2;
    const long = surface.measure(note, 34 * unit, 520);
    surface.text(note, start, noteAt, { size: 34 * unit * Math.min(1, most / long), weight: 520, colour: sheet.ridgeQuiet, align, rtl: words.rtl });
  }
  const rows = Math.ceil(totals.length / columns);
  const from = words.rtl ? width - numbersFrom - numbersRoom : numbersFrom;
  totals.forEach(({ reading: { value, unit: name }, label }, index) => {
    const base = height - margin - (rows - 1 - Math.floor(index / columns)) * rowTall * unit;
    const x = words.rtl ? from + numbersRoom - row.at[index] : from + row.at[index];
    const scale = unit * row.share;
    const size = figure.value * scale;
    surface.text(value, x, base - 34 * unit, { size, weight: 760, colour: sheet.ridgeInk, align, tabular: true });
    if (name) surface.text(name, x + (words.rtl ? -1 : 1) * (surface.measure(value, size, 760, true) + figure.gap * scale), base - 34 * unit, { size: figure.unit * scale, weight: 600, colour: sheet.ridgeInk, align });
    const caption = figure.label * Math.max(scale, unit * 0.9);
    const long = surface.measure(label, caption, 520);
    surface.text(label, x, base, { size: caption * Math.min(1, row.wide[index] / long), weight: 520, colour: sheet.ridgeQuiet, align, rtl: words.rtl });
  });
}
