// Everything one picture needs, worked out once: the line reduced to what can be
// seen, the camera's rail, which parts of the way lie behind a mountain.
import { aim, between, type Box, fit, onScreen, type Place, type View } from "./camera";
import type { Tick } from "./clock";
import { type Measure, type Scale, scaleOf } from "./colour";
import type { Projection } from "./geo";
import { heightAt, type Land } from "./land";
import { clamp, mix } from "./numbers";
import { find, momentAt, nearby, nearest, type Route, traceOf } from "./route";
import { type Sheet, type SheetName, sheets } from "./sheets";
import type { Photograph } from "./surface";
import type { Stop, StopKind } from "./track";
import type { Words } from "./words";

export const figures = ["distance", "height", "tempo", "heart", "time"] as const;
export type Figure = (typeof figures)[number];

/** How the picture looks. Nothing in it depends on the file. */
export type Look = {
  readonly sheet: SheetName;
  /** Radians. Zero looks straight down. */
  readonly tilt: number;
  readonly turn: number;
  readonly camera: "follow" | "whole";
  /** How many times closer than the whole route the camera follows. */
  readonly zoom: number;
  readonly lines: boolean;
  readonly places: boolean;
  readonly marks: boolean;
  readonly ahead: boolean;
  readonly profile: boolean;
  readonly colour: Measure | "plain";
  readonly legend: boolean;
  readonly weight: number;
  readonly figures: readonly Figure[];
};

/** How a picture looks before anybody changed anything. */
export const startLook: Look = {
  sheet: "Meadow",
  tilt: 0.9,
  turn: 0,
  camera: "follow",
  zoom: 2.2,
  lines: true,
  places: true,
  marks: false,
  ahead: true,
  profile: true,
  colour: "plain",
  legend: true,
  weight: 9,
  figures: ["distance", "height", "tempo"],
};

/** The points a line is drawn through. */
export type Trace = {
  readonly count: number;
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly z: Float64Array;
  readonly d: Float64Array;
  /** The colour step from this point to the next. */
  readonly step: Uint8Array;
  readonly starts: ReadonlySet<number>;
};
export type Sign = Place & { readonly name: string; readonly kind: StopKind; /** What is written on it. */ readonly height: number | null };
export type Print = Place & { readonly metres: number; readonly photo: Photograph; readonly caption: string; readonly hold: number };
export type Rival = { readonly route: Route; readonly trace: Trace; readonly names: readonly [string, string] };

export type Scene = {
  readonly route: Route;
  readonly trace: Trace;
  readonly rival: Rival | null;
  readonly land: Land | null;
  readonly sheet: Sheet;
  readonly look: Look;
  readonly scale: Scale | null;
  readonly signs: readonly Sign[];
  readonly prints: readonly Print[];
  readonly title: string;
  readonly note: string;
  readonly words: Words;
  readonly pose: Pick<View, "tilt" | "turn" | "lift" | "base">;
  /** Points of the trace that lie behind higher land. */
  readonly behind: Uint8Array;
  readonly rivalBehind: Uint8Array | null;
  readonly rail: { readonly x: Float64Array; readonly y: Float64Array; readonly z: Float64Array };
};

/** The height at which something is drawn: on the land, also where that is only an estimate. */
export const ground = (land: Land | null, x: number, y: number, z: number): number => (land ? heightAt(land.grid, x, y) : z);

/**
 * Signs for the places in a file. The land beside a recorded way is a guess,
 * and a guess has no business on a sign: the height of a summit comes from the
 * file, or from the recording where it passes the place. Only the land of the
 * sample is `known`.
 */
export function signsFor(stops: readonly Stop[], flat: Projection["flat"], route: Route, land: Land | null, known = false): Sign[] {
  const here = stops.map((stop) => {
    const [x, y] = flat(stop.lat, stop.lon);
    return { x, y, stop };
  });
  return nearby(route, here).map(({ x, y, stop: { name, kind, ele } }) => {
    const beside = () => {
      const { metres, away } = nearest(route, x, y);
      return { z: momentAt(route, metres).z, away };
    };
    const written = () => {
      if (kind !== "summit") return null;
      if (known) return land && ground(land, x, y, 0);
      if (ele !== undefined || !route.z) return ele ?? null;
      const { z, away } = beside();
      return away <= 30 ? z : null;
    };
    // Without land a place stands as high as the way next to it.
    return { x, y, z: land ? ground(land, x, y, 0) : beside().z, name, kind, height: written() };
  });
}

export function makeTrace(route: Route, scale: Scale | null, land: Land | null = null): Trace {
  const { points, starts } = traceOf(route);
  let chosen: ArrayLike<number> = points;
  if (scale) {
    // Where the colour changes there has to be a point.
    const all = new Set<number>(points);
    for (let at = 1; at < route.count; at += 1) if (scale.steps[at] !== scale.steps[at - 1]) all.add(at);
    chosen = [...all].sort((a, b) => a - b);
  }
  const firsts = new Set(starts.map((start) => points[start]));
  const count = chosen.length;
  const pick = (from: ArrayLike<number> | null) => Float64Array.from(chosen, (at) => (from ? from[at] : 0));
  const pens = new Set<number>();
  for (let at = 0; at < count; at += 1) if (firsts.has(chosen[at])) pens.add(at);
  const x = pick(route.x);
  const y = pick(route.y);
  const z = pick(route.z).map((height, at) => ground(land, x[at], y[at], height));
  return { count, x, y, z, d: pick(route.d), step: Uint8Array.from(chosen, (at) => scale?.steps[at] ?? 0), starts: pens };
}

/** Marks the points that somebody looking from below at this angle cannot see. */
export function hiddenBehind(points: { readonly x: ArrayLike<number>; readonly y: ArrayLike<number>; readonly z: ArrayLike<number>; readonly count: number }, land: Land | null, pose: Scene["pose"]): Uint8Array {
  const result = new Uint8Array(points.count);
  const sin = Math.sin(pose.tilt);
  if (!land || sin < 0.02) return result;
  // Towards the viewer on the flat map, and how much higher land must be there to be in the way.
  const towardsX = Math.sin(pose.turn);
  const towardsY = Math.cos(pose.turn);
  const rise = Math.cos(pose.tilt) / (sin * pose.lift);
  const stride = land.grid.cell * 0.8;
  for (let at = 0; at < points.count; at += 1) {
    const z = points.z[at];
    for (let away = stride * 1.5; z + away * rise < land.high; away += stride) {
      const height = heightAt(land.grid, points.x[at] + towardsX * away, points.y[at] + towardsY * away);
      if (Math.floor(height / land.step) * land.step > z + away * rise + land.step * 0.35) {
        result[at] = 1;
        break;
      }
    }
  }
  return result;
}

/** Heights are drawn taller than they are, more so in gentle country, or it would look flat. */
export function liftFor(route: Route): number {
  let west = Number.POSITIVE_INFINITY;
  let east = Number.NEGATIVE_INFINITY;
  let north = Number.POSITIVE_INFINITY;
  let south = Number.NEGATIVE_INFINITY;
  for (let at = 0; at < route.count; at += 1) {
    west = Math.min(west, route.x[at]);
    east = Math.max(east, route.x[at]);
    north = Math.min(north, route.y[at]);
    south = Math.max(south, route.y[at]);
  }
  const range = (route.high ?? 0) - (route.low ?? 0);
  return range > 0 ? clamp((0.3 * Math.max(east - west, south - north)) / range, 1, 6) : 1;
}

/** The place on the drawn land this many metres along the way. */
export function spotOn(route: Route, land: Land | null, metres: number): Place {
  const { x, y, z } = momentAt(route, metres);
  return { x, y, z: ground(land, x, y, z) };
}

const railPoints = 480;
/** The way without its little bends, for a camera that does not shake. */
function railOf(route: Route, zoom: number, land: Land | null): Scene["rail"] {
  const at = Array.from({ length: railPoints }, (_, index) => spotOn(route, land, (route.length * index) / (railPoints - 1)));
  const reach = Math.max(2, Math.round(railPoints / (9 + zoom * 5)));
  const smooth = (values: Float64Array) => {
    let now = values;
    for (let round = 0; round < 3; round += 1) {
      const next = new Float64Array(now.length);
      for (let index = 0; index < now.length; index += 1) {
        const side = Math.min(reach, index, now.length - 1 - index);
        let sum = 0;
        for (let other = index - side; other <= index + side; other += 1) sum += now[other];
        next[index] = sum / (side * 2 + 1);
      }
      now = next;
    }
    return now;
  };
  return { x: smooth(Float64Array.from(at, (one) => one.x)), y: smooth(Float64Array.from(at, (one) => one.y)), z: smooth(Float64Array.from(at, (one) => one.z)) };
}

function railAt(scene: Scene, metres: number): Place {
  const at = clamp(metres / scene.route.length) * (railPoints - 1);
  const index = Math.min(railPoints - 2, Math.floor(at));
  const share = at - index;
  const { x, y, z } = scene.rail;
  return { x: mix(x[index], x[index + 1], share), y: mix(y[index], y[index + 1], share), z: mix(z[index], z[index + 1], share) };
}

export type Ingredients = {
  readonly route: Route;
  readonly rival?: { readonly route: Route; readonly names: readonly [string, string] } | null;
  readonly land: Land | null;
  readonly look: Look;
  readonly signs?: readonly Sign[];
  readonly prints?: readonly Print[];
  readonly title?: string;
  readonly note?: string;
  readonly words: Words;
};

export function makeScene({ route, rival = null, land, look, signs = [], prints = [], title = "", note = "", words }: Ingredients): Scene {
  const sheet: Sheet = sheets[look.sheet];
  const scale = look.colour === "plain" ? null : scaleOf(route, look.colour, { dark: sheet.dark, units: words.units, tempo: words.tempo });
  const trace = makeTrace(route, scale, land);
  const base = route.z ? (Math.min(...trace.z) + Math.max(...trace.z)) / 2 : 0;
  const pose = { tilt: route.z ? look.tilt : Math.min(look.tilt, 0.0001), turn: look.turn, lift: liftFor(route), base };
  const other = rival && { route: rival.route, trace: makeTrace(rival.route, null, land), names: rival.names };
  return {
    route,
    trace,
    rival: other,
    land,
    sheet,
    look,
    scale,
    signs,
    prints: [...prints].sort((a, b) => a.metres - b.metres),
    title,
    note,
    words,
    pose,
    behind: hiddenBehind(trace, land, pose),
    rivalBehind: other && hiddenBehind(other.trace, land, pose),
    rail: railOf(route, look.zoom, land),
  };
}

/** The same scene from another side, for dragging the map around. */
export function turned(scene: Scene, tilt: number, turn: number): Scene {
  const pose = { ...scene.pose, tilt: scene.route.z ? tilt : 0, turn };
  return { ...scene, look: { ...scene.look, tilt, turn }, pose, behind: hiddenBehind(scene.trace, scene.land, pose), rivalBehind: scene.rival && hiddenBehind(scene.rival.trace, scene.land, pose) };
}

const spots = (trace: Trace): Place[] => {
  const stride = Math.max(1, Math.floor(trace.count / 700));
  const all: Place[] = [];
  for (let at = 0; at < trace.count; at += stride) all.push({ x: trace.x[at], y: trace.y[at], z: trace.z[at] });
  return all;
};

/** The view that shows the whole route inside a part of the picture. */
export const wholeView = (scene: Scene, box: Box): View => fit([...spots(scene.trace), ...(scene.rival ? spots(scene.rival.trace) : [])], box, scene.pose);

/** The whole view from as near as the camera comes. How things lie to each other is the same all along the way. */
export const closer = (whole: View, { look }: Pick<Scene, "look">): View => ({ ...whole, scale: whole.scale * look.zoom });

/** Where the camera is at one moment of the film. */
export function viewAt(scene: Scene, box: Box, tick: Pick<Tick, "metres" | "close">, whole = wholeView(scene, box)): View {
  if (scene.look.camera === "whole" || tick.close <= 0) return whole;
  const target = railAt(scene, tick.metres);
  const near = aim(scene.pose, closer(whole, scene).scale, target, box.x + box.width / 2, box.y + box.height / 2);
  return between(whole, near, tick.close, target);
}

/** A point of the trace, or a place between two of them. */
export function along(trace: Trace, metres: number): { index: number; share: number } {
  const index = Math.min(trace.count - 2, find(trace.d, metres, trace.count));
  const run = trace.d[index + 1] - trace.d[index];
  return { index, share: run > 0 ? clamp((metres - trace.d[index]) / run) : 0 };
}

export type Stretch = { readonly behind: boolean; readonly step: number; readonly points: Float32Array };

/** A part of the line as it appears on the picture, cut where it changes colour or goes behind a mountain. */
export function stretches(trace: Trace, behind: Uint8Array, view: View, from: number, to: number, byStep: boolean): Stretch[] {
  const found: Stretch[] = [];
  if (to <= from) return found;
  const first = along(trace, from);
  const last = along(trace, to);
  let open: number[] = [];
  let now = { behind: false, step: 0 };
  const close = () => {
    if (open.length >= 4) found.push({ ...now, points: Float32Array.from(open) });
    open = [];
  };
  const spot = (index: number, share: number) => {
    const next = Math.min(trace.count - 1, index + 1);
    return onScreen(view, { x: mix(trace.x[index], trace.x[next], share), y: mix(trace.y[index], trace.y[next], share), z: mix(trace.z[index], trace.z[next], share) });
  };
  for (let at = first.index; at <= last.index; at += 1) {
    if (at + 1 >= trace.count) break;
    if (trace.starts.has(at + 1)) {
      close();
      continue;
    }
    const is = { behind: behind[at] === 1 && behind[at + 1] === 1, step: byStep ? trace.step[at] : 0 };
    if (!open.length || is.behind !== now.behind || is.step !== now.step) {
      const start = spot(at, at === first.index ? first.share : 0);
      if (open.length) close();
      now = is;
      open.push(...start);
    }
    open.push(...spot(at, at === last.index ? last.share : 1));
  }
  close();
  return found;
}
