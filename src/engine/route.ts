// A track made ready for the map: positions in metres, and at every point how
// far, how high, how fast. What the owner wants to keep private is cut out here,
// before anything else gets to see it.
import type { Projection } from "./geo";
import { distance } from "./geo";
import { clamp, mix } from "./numbers";
import type { Track } from "./track";

/** A circle on the flat map, in metres. Nothing inside it leaves this module. */
export type Zone = { readonly x: number; readonly y: number; readonly radius: number };
export type Span = readonly [from: number, to: number];

export type Route = {
  readonly count: number;
  /** Metres east and south of the middle of the map. */
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** Metres above the sea, without the jitter of the device. */
  readonly z: Float32Array | null;
  /** Metres walked so far. Jumps between pieces do not count. */
  readonly d: Float64Array;
  /** Seconds on the way so far. Pauses between pieces do not count. */
  readonly t: Float64Array | null;
  /** Seconds since 1970, to find where a photo was taken. */
  readonly clock: Float64Array | null;
  /** Which point of the file this is, whichever way round it is walked. Fractions lie between two points. */
  readonly origin: Float64Array;
  /** Metres per second. */
  readonly speed: Float32Array | null;
  /** Metres up for every metre along; downhill is negative. */
  readonly slope: Float32Array | null;
  readonly heart: Float32Array | null;
  /** The first point of every piece. The line is not drawn up to these. */
  readonly starts: readonly number[];
  readonly length: number;
  readonly duration: number | null;
  readonly ascent: number | null;
  readonly descent: number | null;
  readonly low: number | null;
  readonly high: number | null;
};

/** Fills holes in a series by going in a straight line between its neighbours. Null when less than half is known. */
function complete<T extends Float32Array | Float64Array>(values: T | null, along: Float64Array): T | null {
  if (!values) return null;
  let known = 0;
  for (const value of values) if (!Number.isNaN(value)) known += 1;
  if (known * 2 <= values.length) return null;
  if (known === values.length) return values;
  const all = values.slice() as T;
  let before = -1;
  for (let at = 0; at < all.length; at += 1) {
    if (Number.isNaN(values[at])) continue;
    for (let hole = before + 1; hole < at; hole += 1) {
      const share = before < 0 ? 1 : (along[hole] - along[before]) / (along[at] - along[before] || 1);
      all[hole] = before < 0 ? values[at] : values[before] + (values[at] - values[before]) * share;
    }
    before = at;
  }
  for (let hole = before + 1; hole < all.length; hole += 1) all[hole] = values[before];
  return all;
}

/** The mean around every point, within a distance to both sides. */
function smoothed(values: Float32Array, along: Float64Array, reach: number): Float32Array {
  const count = values.length;
  const sums = new Float64Array(count + 1);
  for (let at = 0; at < count; at += 1) sums[at + 1] = sums[at] + values[at];
  const result = new Float32Array(count);
  let from = 0;
  let to = 0;
  for (let at = 0; at < count; at += 1) {
    while (along[at] - along[from] > reach) from += 1;
    while (to + 1 < count && along[to + 1] - along[at] <= reach) to += 1;
    // The same number of points on both sides, or the ends would be pulled inwards.
    const side = Math.min(at - from, to - at);
    result[at] = (sums[at + side + 1] - sums[at - side]) / (side * 2 + 1);
  }
  return result;
}

/** How much `values` changes for every unit of `along`, measured over a stretch around each point. */
function change(values: ArrayLike<number>, along: ArrayLike<number>, reach: number): Float32Array {
  const count = values.length;
  const result = new Float32Array(count);
  let from = 0;
  let to = 0;
  for (let at = 0; at < count; at += 1) {
    while (from < at && along[at] - along[from + 1] >= reach) from += 1;
    if (to < at) to = at;
    while (to < count - 1 && along[to] - along[at] < reach) to += 1;
    const run = along[to] - along[from];
    result[at] = run > 0 ? (values[to] - values[from]) / run : 0;
  }
  return result;
}

/** Metres climbed. A rise counts once it is more than the device may have made up. */
export function climbed(heights: ArrayLike<number>, starts: readonly number[] = [0], doubt = 3): number {
  const fresh = new Set(starts);
  let total = 0;
  let low = heights[0];
  let high = heights[0];
  const close = () => {
    if (high - low >= doubt) total += high - low;
  };
  for (let at = 1; at < heights.length; at += 1) {
    const height = heights[at];
    if (fresh.has(at)) {
      close();
      low = height;
      high = height;
    } else if (height > high) high = height;
    else if (height < high - doubt || height < low) {
      close();
      low = height;
      high = height;
    }
  }
  close();
  return total;
}

/** Where a straight line lies outside all circles, as shares of its length. */
export function outside(ax: number, ay: number, bx: number, by: number, zones: readonly Zone[]): Span[] {
  let open: Span[] = [[0, 1]];
  const dx = bx - ax;
  const dy = by - ay;
  const square = dx * dx + dy * dy;
  for (const { x, y, radius } of zones) {
    const fx = ax - x;
    const fy = ay - y;
    if (square === 0) {
      if (fx * fx + fy * fy < radius * radius) return [];
      continue;
    }
    const half = (fx * dx + fy * dy) / square;
    const inside = half * half - (fx * fx + fy * fy - radius * radius) / square;
    if (inside <= 0) continue;
    const enter = -half - Math.sqrt(inside);
    const leave = -half + Math.sqrt(inside);
    open = open.flatMap(([from, to]): Span[] => {
      if (leave <= from || enter >= to) return [[from, to]];
      const rest: Span[] = [];
      if (enter > from) rest.push([from, enter]);
      if (leave < to) rest.push([leave, to]);
      return rest;
    });
    if (!open.length) return open;
  }
  return open;
}

/**
 * The circles that hide the places where a route begins and ends. Each covers
 * everything within the radius, but is moved a little and larger to match:
 * the middle of the hole in the line is then not the front door.
 */
export function zonesFor(ends: readonly (readonly [x: number, y: number])[], radius: number, chance: number): Zone[] {
  if (radius <= 0) return [];
  return ends.map(([x, y]) => {
    const angle = chance * Math.PI * 2;
    const away = radius * (0.18 + 0.27 * ((chance * 61.8) % 1));
    return { x: x + Math.cos(angle) * away, y: y + Math.sin(angle) * away, radius: radius + away };
  });
}

/** Whether a place lies in one of the circles. */
export const isHidden = (zones: readonly Zone[], x: number, y: number): boolean => zones.some((zone) => Math.hypot(x - zone.x, y - zone.y) < zone.radius);

export type Cutting = {
  /** What may be shown. Null when nothing is left. */
  readonly route: Route | null;
  /** The parts that are kept back, in metres along the whole track. */
  readonly hidden: readonly Span[];
  /** Metres of the whole track, seconds and metres climbed before the first point that is shown. */
  readonly whole: number;
  readonly before: { readonly distance: number; readonly time: number; readonly ascent: number };
};

/** The two ends of a track on the flat map, in the order it is walked. */
export function endsOf(track: Track, { flat }: Projection): [readonly [number, number], readonly [number, number]] {
  const last = track.lat.length - 1;
  return [flat(track.lat[0], track.lon[0]), flat(track.lat[last], track.lon[last])];
}

export function prepare(track: Track, projection: Projection, { reverse = false, zones = [] }: { reverse?: boolean; zones?: readonly Zone[] } = {}): Cutting {
  const total = track.lat.length;
  const from = (index: number) => (reverse ? total - 1 - index : index);
  const starts = reverse ? [0, ...track.pieces.slice(1).map((start) => total - start).reverse()] : [...track.pieces];
  const fresh = new Set(starts);

  // The whole track first: smoothing at the edge of a circle may use what lies behind it, the picture may not.
  const x = new Float64Array(total);
  const y = new Float64Array(total);
  const d = new Float64Array(total);
  for (let at = 0; at < total; at += 1) {
    const here = from(at);
    const [east, south] = projection.flat(track.lat[here], track.lon[here]);
    x[at] = east;
    y[at] = south;
    if (!at) continue;
    const last = from(at - 1);
    d[at] = d[at - 1] + (fresh.has(at) ? 0 : distance({ lat: track.lat[last], lon: track.lon[last] }, { lat: track.lat[here], lon: track.lon[here] }));
  }
  const pick = <T extends Float32Array | Float64Array>(values: T | null): T | null => (values && reverse ? (values.slice().reverse() as T) : values);
  const rawHeights = complete(pick(track.ele), d);
  const heart = complete(pick(track.heart), d);
  const clock = complete(pick(track.time), d);
  let t: Float64Array | null = null;
  if (clock) {
    t = new Float64Array(total);
    for (let at = 1; at < total; at += 1) t[at] = t[at - 1] + (fresh.has(at) ? 0 : Math.max(0, reverse ? clock[at - 1] - clock[at] : clock[at] - clock[at - 1]));
    if (t[total - 1] <= 0) t = null;
  }
  const z = rawHeights ? smoothed(rawHeights, d, 18) : null;
  const speed = t ? change(d, t, 12) : null;
  const slope = z ? change(z, d, 45) : null;

  // Then only what lies outside the circles.
  type Row = { from: number; to: number; share: number };
  const rows: Row[] = [];
  const kept: number[] = [];
  const hidden: [number, number][] = [];
  const hide = (start: number, end: number) => {
    const last = hidden[hidden.length - 1];
    if (last && start <= last[1] + 1e-6) last[1] = Math.max(last[1], end);
    else if (end > start) hidden.push([start, end]);
  };
  let pen = false;
  for (let at = 1; at < total; at += 1) {
    if (fresh.has(at)) {
      pen = false;
      continue;
    }
    const spans = zones.length ? outside(x[at - 1], y[at - 1], x[at], y[at], zones) : ([[0, 1]] as Span[]);
    const step = d[at] - d[at - 1];
    let done = 0;
    for (const [open, close] of spans) {
      hide(d[at - 1] + step * done, d[at - 1] + step * open);
      done = close;
      if (!pen || open > 0) {
        kept.push(rows.length);
        rows.push({ from: at - 1, to: at, share: open });
      }
      rows.push({ from: at - 1, to: at, share: close });
      pen = close >= 1;
    }
    hide(d[at - 1] + step * done, d[at]);
    if (!spans.length) pen = false;
  }
  const whole = d[total - 1];
  const count = rows.length;
  const take = (values: ArrayLike<number>, row: Row) => values[row.from] + (values[row.to] - values[row.from]) * row.share;
  const column = <T extends Float32Array | Float64Array>(values: T, into: T): T => {
    rows.forEach((row, at) => {
      into[at] = take(values, row);
    });
    return into;
  };
  const start = rows[0];
  const before = {
    distance: start ? take(d, start) : 0,
    time: start && t ? take(t, start) : 0,
    ascent: start && z && start.to > 1 ? climbed(z.subarray(0, start.to), starts.filter((one) => one < start.to)) : 0,
  };
  const pens = new Set(kept);
  /** Counts on where the line goes on, and stands still where it was lifted. */
  const running = (values: Float64Array): Float64Array => {
    const result = new Float64Array(count);
    for (let at = 1; at < count; at += 1) result[at] = result[at - 1] + (pens.has(at) ? 0 : take(values, rows[at]) - take(values, rows[at - 1]));
    return result;
  };
  const metres = running(d);
  const length = count ? metres[count - 1] : 0;
  if (length <= 0) return { route: null, hidden, whole, before };
  const heights = z ? column(z, new Float32Array(count)) : null;
  const time = t ? running(t) : null;
  let low: number | null = null;
  let high: number | null = null;
  if (heights) {
    low = Number.POSITIVE_INFINITY;
    high = Number.NEGATIVE_INFINITY;
    for (const height of heights) {
      low = Math.min(low, height);
      high = Math.max(high, height);
    }
  }
  return {
    hidden,
    whole,
    before,
    route: {
      count,
      x: column(x, new Float64Array(count)),
      y: column(y, new Float64Array(count)),
      z: heights,
      d: metres,
      t: time,
      clock: clock ? column(clock, new Float64Array(count)) : null,
      origin: Float64Array.from(rows, (row) => mix(from(row.from), from(row.to), row.share)),
      speed: speed ? column(speed, new Float32Array(count)) : null,
      slope: slope ? column(slope, new Float32Array(count)) : null,
      heart: heart ? column(heart, new Float32Array(count)) : null,
      starts: kept,
      length,
      duration: time && time[count - 1] > 0 ? time[count - 1] : null,
      ascent: heights ? climbed(heights, kept) : null,
      descent: heights ? climbed(heights.map((height) => -height), kept) : null,
      low,
      high,
    },
  };
}

/** The last point at or before a value in a rising series. */
export function find(values: ArrayLike<number>, wanted: number, count = values.length): number {
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (values[middle] <= wanted) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** Everything known about one place on the route. */
export type Moment = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly d: number;
  readonly t: number | null;
  readonly speed: number | null;
  readonly slope: number | null;
  readonly heart: number | null;
  readonly index: number;
};

function between(route: Route, index: number, share: number): Moment {
  const next = Math.min(route.count - 1, index + 1);
  const pick = (values: ArrayLike<number>) => values[index] + (values[next] - values[index]) * share;
  return {
    x: pick(route.x),
    y: pick(route.y),
    z: route.z ? pick(route.z) : 0,
    d: pick(route.d),
    t: route.t ? pick(route.t) : null,
    speed: route.speed ? pick(route.speed) : null,
    slope: route.slope ? pick(route.slope) : null,
    heart: route.heart ? pick(route.heart) : null,
    index,
  };
}

/** The place this many metres along the way. */
export function momentAt(route: Route, metres: number): Moment {
  const wanted = clamp(metres, 0, route.length);
  const index = Math.min(route.count - 2, find(route.d, wanted, route.count));
  const run = route.d[index + 1] - route.d[index];
  return between(route, index, run > 0 ? (wanted - route.d[index]) / run : 0);
}

/** How far someone was after this many seconds. */
export function metresAfter(route: Route, seconds: number): number {
  if (!route.t || !route.duration) return 0;
  const wanted = clamp(seconds, 0, route.duration);
  const index = Math.min(route.count - 2, find(route.t, wanted, route.count));
  const run = route.t[index + 1] - route.t[index];
  return route.d[index] + (run > 0 ? ((wanted - route.t[index]) / run) * (route.d[index + 1] - route.d[index]) : 0);
}

/** How far along the way a point of the file is. Null when it lies in a part that is kept back. */
export function metresOf(route: Route, point: number): number | null {
  const { origin, d, count } = route;
  const falling = origin[count - 1] < origin[0];
  const series = falling ? Float64Array.from(origin, (value) => -value) : origin;
  const wanted = falling ? -point : point;
  if (wanted < series[0] - 1e-6 || wanted > series[count - 1] + 1e-6) return null;
  const at = Math.min(count - 2, find(series, wanted, count));
  const run = series[at + 1] - series[at];
  const share = run > 0 ? (wanted - series[at]) / run : 0;
  // Between two pieces there is nothing, unless it is one of their ends.
  if (route.starts.includes(at + 1) && share > 1e-6 && share < 1 - 1e-6) return run > 1.001 || run % 1 !== 0 ? null : d[at];
  return mix(d[at], d[at + 1], share);
}

/** The point of the file this many metres along the way. */
export function pointAt(route: Route, metres: number): number {
  const at = Math.min(route.count - 2, find(route.d, clamp(metres, 0, route.length), route.count));
  const run = route.d[at + 1] - route.d[at];
  return mix(route.origin[at], route.origin[at + 1], run > 0 ? (clamp(metres, 0, route.length) - route.d[at]) / run : 0);
}

/** The metre of the route that lies closest to a place on the flat map, and how far away it is. */
export function nearest(route: Route, x: number, y: number, wanted?: (metres: number) => number): { metres: number; away: number } {
  const pens = new Set(route.starts);
  let best = Number.POSITIVE_INFINITY;
  let away = Number.POSITIVE_INFINITY;
  let metres = 0;
  for (let at = 1; at < route.count; at += 1) {
    if (pens.has(at)) continue;
    const ax = route.x[at - 1];
    const ay = route.y[at - 1];
    const dx = route.x[at] - ax;
    const dy = route.y[at] - ay;
    const share = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
    const gap = Math.hypot(x - ax - dx * share, y - ay - dy * share);
    const here = route.d[at - 1] + (route.d[at] - route.d[at - 1]) * share;
    // Where a route passes twice, something else has to decide, such as the time.
    const cost = gap + (wanted ? wanted(here) : 0);
    if (cost < best) {
      best = cost;
      away = gap;
      metres = here;
    }
  }
  return { metres, away };
}

/** Which points of a line are worth drawing: the others lie on it within the tolerance (Douglas and Peucker). */
export function worthDrawing(x: ArrayLike<number>, y: ArrayLike<number>, z: ArrayLike<number> | null, from: number, to: number, tolerance: number): number[] {
  const keep = new Uint8Array(to - from);
  keep[0] = 1;
  keep[to - from - 1] = 1;
  const work: Span[] = [[from, to - 1]];
  for (let span = work.pop(); span; span = work.pop()) {
    const [first, last] = span;
    let far = 0;
    let at = -1;
    const dx = x[last] - x[first];
    const dy = y[last] - y[first];
    const dz = z ? z[last] - z[first] : 0;
    const square = dx * dx + dy * dy + dz * dz;
    for (let index = first + 1; index < last; index += 1) {
      const px = x[index] - x[first];
      const py = y[index] - y[first];
      const pz = z ? z[index] - z[first] : 0;
      const share = square > 0 ? clamp((px * dx + py * dy + pz * dz) / square) : 0;
      const gap = Math.hypot(px - dx * share, py - dy * share, pz - dz * share);
      if (gap > far) {
        far = gap;
        at = index;
      }
    }
    if (at < 0 || far <= tolerance) continue;
    keep[at - from] = 1;
    work.push([first, at], [at, last]);
  }
  const result: number[] = [];
  keep.forEach((is, index) => {
    if (is) result.push(from + index);
  });
  return result;
}

/** The points a route is drawn through: at most a few thousand, whatever was recorded. */
export function traceOf(route: Route, most = 3600): { points: Int32Array; starts: readonly number[] } {
  let west = Number.POSITIVE_INFINITY;
  let east = Number.NEGATIVE_INFINITY;
  for (const x of route.x) {
    west = Math.min(west, x);
    east = Math.max(east, x);
  }
  let north = Number.POSITIVE_INFINITY;
  let south = Number.NEGATIVE_INFINITY;
  for (const y of route.y) {
    north = Math.min(north, y);
    south = Math.max(south, y);
  }
  let tolerance = Math.max(east - west, south - north) / 4000;
  for (;;) {
    const points: number[] = [];
    const starts: number[] = [];
    route.starts.forEach((start, piece) => {
      starts.push(points.length);
      points.push(...worthDrawing(route.x, route.y, route.z, start, route.starts[piece + 1] ?? route.count, tolerance));
    });
    if (points.length <= most) return { points: Int32Array.from(points), starts };
    tolerance *= 1.7;
  }
}
