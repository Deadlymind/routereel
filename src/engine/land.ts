// The land under the route: a grid of heights, cut into plates of equal height.
//
// No map is downloaded for this. The only heights there are come from the track
// itself, so the land is made to agree with them: rolling noise gives it its
// shape, the difference to the recorded heights is spread over the whole grid,
// and both are added up. On the route the land has the height from the file.
// Around it, it is a guess that fits.
import { rough } from "./noise";
import { clamp, mix, soft } from "./numbers";
import { type Outline, outline } from "./surface";

/** Heights in metres on a square grid. x runs east and y south, in metres on the flat map. */
export type Grid = { readonly size: number; readonly x: number; readonly y: number; readonly cell: number; readonly heights: Float32Array };

/** One layer of the relief: everything at least this high. */
export type Plate = {
  readonly height: number;
  /** Every fifth line is drawn heavier, as on a hiking map. */
  readonly heavy: boolean;
  readonly area: Outline;
  /** The parts of its edge that face the light and those that turn away from it. */
  readonly lit: Outline;
  readonly shade: Outline;
};
export type Label = { readonly x: number; readonly y: number; readonly dx: number; readonly dy: number; readonly height: number; /** What stands there, in metres or in feet. */ readonly written: string };

export type Land = {
  readonly grid: Grid;
  readonly low: number;
  readonly high: number;
  /** Metres between two contour lines. */
  readonly step: number;
  readonly plates: readonly Plate[];
  readonly labels: readonly Label[];
  /** The surface of the water and everything below it, or null when the land is dry. */
  readonly water: { readonly level: number; readonly area: Outline } | null;
  /** The same lines in one piece each, for the flat map, where they all lie in one plane. */
  readonly flat: { readonly thin: Outline; readonly heavy: Outline; readonly lit: Outline; readonly shade: Outline };
};

/** The height of any place, between the four nearest points of the grid. */
export function heightAt(grid: Grid, x: number, y: number): number {
  const last = grid.size - 1;
  const gx = clamp((x - grid.x) / grid.cell, 0, last);
  const gy = clamp((y - grid.y) / grid.cell, 0, last);
  const i = Math.min(last - 1, Math.floor(gx));
  const j = Math.min(last - 1, Math.floor(gy));
  const u = gx - i;
  const v = gy - j;
  const at = j * grid.size + i;
  const { heights, size } = grid;
  return (heights[at] * (1 - u) + heights[at + 1] * u) * (1 - v) + (heights[at + size] * (1 - u) + heights[at + size + 1] * u) * v;
}

/** A square piece of a grid around a place. */
export function crop({ size, x, y, cell, heights }: Grid, aroundX: number, aroundY: number, reach: number): Grid {
  const left = clamp(Math.floor((aroundX - reach - x) / cell), 0, size - 2);
  const top = clamp(Math.floor((aroundY - reach - y) / cell), 0, size - 2);
  const wide = Math.max(2, Math.min(size - Math.max(left, top), Math.ceil((reach * 2) / cell) + 1));
  const piece = new Float32Array(wide * wide);
  for (let row = 0; row < wide; row += 1) piece.set(heights.subarray((top + row) * size + left, (top + row) * size + left + wide), row * wide);
  return { size: wide, x: x + left * cell, y: y + top * cell, cell, heights: piece };
}

/** The heights with one more row and column of points around them, lower than everything. */
function framed({ size, heights }: Grid): Float32Array {
  const wide = size + 2;
  const all = new Float32Array(wide * wide).fill(Number.NEGATIVE_INFINITY);
  for (let j = 0; j < size; j += 1) all.set(heights.subarray(j * size, (j + 1) * size), (j + 1) * wide + 1);
  return all;
}

/**
 * The edges of everything at or above a height, as closed rings with the high
 * side on their right (marching squares). The world outside the grid counts as
 * low, so every ring closes. Rings around less than `smallest` cells are left out.
 */
export function rings(grid: Grid, level: number, smallest = 0, heights = framed(grid)): Float32Array[] {
  const { size, cell } = grid;
  const wide = size + 2;
  // An edge of the grid is named after the point it starts at: first all that run across, then all that run down.
  const downwards = wide * wide;
  const next = new Int32Array(downwards * 2).fill(-1);
  const starts: number[] = [];
  const link = (from: number, to: number) => {
    next[from] = to;
    starts.push(from);
  };
  for (let j = 0; j < wide - 1; j += 1) {
    let at = j * wide;
    let a = heights[at] >= level ? 1 : 0;
    let d = heights[at + wide] >= level ? 8 : 0;
    for (let i = 0; i < wide - 1; i += 1, at += 1) {
      const b = heights[at + 1] >= level;
      const c = heights[at + wide + 1] >= level;
      const kind = a | (b ? 2 : 0) | (c ? 4 : 0) | d;
      a = b ? 1 : 0;
      d = c ? 8 : 0;
      if (kind === 0 || kind === 15) continue;
      const top = at;
      const bottom = at + wide;
      const left = downwards + at;
      const right = left + 1;
      switch (kind) {
        case 1: link(top, left); break;
        case 2: link(right, top); break;
        case 3: link(right, left); break;
        case 4: link(bottom, right); break;
        case 6: link(bottom, top); break;
        case 7: link(bottom, left); break;
        case 8: link(left, bottom); break;
        case 9: link(top, bottom); break;
        case 11: link(right, bottom); break;
        case 12: link(left, right); break;
        case 13: link(top, right); break;
        case 14: link(left, top); break;
        default: {
          // Two corners across from each other: the middle decides whether they belong together.
          const joined = (heights[at] + heights[at + 1] + heights[at + wide] + heights[at + wide + 1]) / 4 >= level;
          if (kind === 5) {
            link(top, joined ? right : left);
            link(bottom, joined ? left : right);
          } else {
            link(right, joined ? bottom : top);
            link(left, joined ? top : bottom);
          }
        }
      }
    }
  }

  const found: Float32Array[] = [];
  const near = cell * 0.32;
  for (const start of starts) {
    if (next[start] < 0) continue;
    const ring: number[] = [];
    let edge = start;
    let twice = 0;
    while (next[edge] >= 0) {
      const vertical = edge >= downwards;
      const one = vertical ? edge - downwards : edge;
      const two = vertical ? one + wide : one + 1;
      const from = heights[one];
      const to = heights[two];
      // On the rim the ring runs along the outermost points.
      const share = from === Number.NEGATIVE_INFINITY ? 1 : to === Number.NEGATIVE_INFINITY ? 0 : clamp((level - from) / (to - from || 1e-9));
      const i = (one % wide) - 1 + (vertical ? 0 : share);
      const j = Math.floor(one / wide) - 1 + (vertical ? share : 0);
      const x = grid.x + i * cell;
      const y = grid.y + j * cell;
      const count = ring.length;
      // Crossings next to a grid point come in pairs. One of them is enough.
      if (count < 2 || Math.hypot(x - ring[count - 2], y - ring[count - 1]) > near) {
        if (count) twice += ring[count - 2] * y - x * ring[count - 1];
        ring.push(x, y);
      }
      const after = next[edge];
      next[edge] = -1;
      edge = after;
    }
    if (ring.length < 8) continue;
    twice += ring[ring.length - 2] * ring[1] - ring[0] * ring[ring.length - 1];
    if (Math.abs(twice) >= smallest * 2 * cell * cell) found.push(Float32Array.from(ring));
  }
  return found;
}

/** Whether a place lies on the rim of the grid or beyond it. */
const outside = ({ x, y, size, cell }: Grid, east: number, south: number): boolean => Math.max(Math.abs(east - x - (cell * (size - 1)) / 2), Math.abs(south - y - (cell * (size - 1)) / 2)) > (cell * (size - 1)) / 2 - cell * 0.01;

/**
 * Past the grid the land goes on as it is at its rim. What rings have there is
 * moved outwards, further than any picture reaches, or the end of the grid
 * would show as a straight line across the plain.
 */
function carriedOn(all: readonly Float32Array[], grid: Grid): readonly Float32Array[] {
  const middleX = grid.x + (grid.cell * (grid.size - 1)) / 2;
  const middleY = grid.y + (grid.cell * (grid.size - 1)) / 2;
  for (const ring of all) {
    for (let at = 0; at < ring.length; at += 2) {
      if (!outside(grid, ring[at], ring[at + 1])) continue;
      ring[at] = middleX + (ring[at] - middleX) * 7;
      ring[at + 1] = middleY + (ring[at + 1] - middleY) * 7;
    }
  }
  return all;
}

/** Splits rings into the stretches that face a light in the north-west and those that turn away from it. */
function lighting(all: readonly Float32Array[]): { lit: Float32Array[]; shade: Float32Array[] } {
  const lit: Float32Array[] = [];
  const shade: Float32Array[] = [];
  for (const ring of all) {
    const count = ring.length / 2;
    const side = (index: number) => {
      const a = ((index % count) + count) % count;
      const b = (a + 1) % count;
      const dx = ring[b * 2] - ring[a * 2];
      const dy = ring[b * 2 + 1] - ring[a * 2 + 1];
      const facing = (dx - dy) / (Math.hypot(dx, dy) * Math.SQRT2 || 1);
      return facing > 0.38 ? 1 : facing < -0.38 ? -1 : 0;
    };
    // Begin where the side changes, so that no stretch is cut in two.
    let first = 0;
    while (first < count && side(first) === side(first - 1)) first += 1;
    let open: number[] = [];
    let now = 0;
    const close = () => {
      if (now && open.length >= 6) (now > 0 ? lit : shade).push(Float32Array.from(open));
      open = [];
    };
    for (let step = 0; step < count; step += 1) {
      const at = (first + step) % count;
      const is = side(at);
      if (is !== now || !open.length) {
        close();
        now = is;
        open = [ring[at * 2], ring[at * 2 + 1]];
      }
      const to = (at + 1) % count;
      open.push(ring[to * 2], ring[to * 2 + 1]);
    }
    close();
  }
  return { lit, shade };
}

/** Straight places on the heavy lines where the height can be written: more than one map needs, because a route or a name may be in the way. */
function labels(plates: readonly Plate[], grid: Grid, water: number | null, measure: number): Label[] {
  const extent = grid.cell * (grid.size - 1);
  const found: Label[] = [];
  for (const plate of plates) {
    if (!plate.heavy || (water !== null && plate.height <= water)) continue;
    for (const ring of plate.area.parts) {
      const count = ring.length / 2;
      const reach = Math.max(2, Math.round((extent * 0.012) / grid.cell));
      if (count < reach * 10) continue;
      const shares = Math.min(8, Math.max(1, Math.round((count * grid.cell) / (extent * 0.25))));
      for (let part = 0; part < shares; part += 1) {
        let best = -1;
        let straight = 0.93;
        for (let at = Math.floor((part * count) / shares); at < Math.floor(((part + 1) * count) / shares); at += 1) {
          const a = (at - reach + count) % count;
          const b = (at + reach) % count;
          const x = ring[at * 2];
          const y = ring[at * 2 + 1];
          if (outside(grid, ring[a * 2], ring[a * 2 + 1]) || outside(grid, x, y) || outside(grid, ring[b * 2], ring[b * 2 + 1])) continue;
          const across = Math.hypot(ring[b * 2] - ring[a * 2], ring[b * 2 + 1] - ring[a * 2 + 1]);
          const along = Math.hypot(x - ring[a * 2], y - ring[a * 2 + 1]) + Math.hypot(ring[b * 2] - x, ring[b * 2 + 1] - y);
          if (across / along <= straight) continue;
          if (found.some((one) => Math.hypot(one.x - x, one.y - y) < extent * 0.035)) continue;
          straight = across / along;
          best = at;
        }
        if (best < 0) continue;
        const a = (best - reach + count) % count;
        const b = (best + reach) % count;
        const length = Math.hypot(ring[b * 2] - ring[a * 2], ring[b * 2 + 1] - ring[a * 2 + 1]);
        found.push({ x: ring[best * 2], y: ring[best * 2 + 1], dx: (ring[b * 2] - ring[a * 2]) / length, dy: (ring[b * 2 + 1] - ring[a * 2 + 1]) / length, height: plate.height, written: String(Math.round((plate.height / measure) * 10) / 10) });
      }
    }
  }
  return found;
}

/** Metres or feet between two contour lines, so that there are neither a handful nor a hundred of them. */
export function spacing(range: number): number {
  const wanted = Math.max(2, range / 26);
  const power = 10 ** Math.floor(Math.log10(wanted));
  const off = (step: number) => Math.abs(Math.log(step / wanted));
  return [1, 2, 2.5, 4, 5, 10].map((step) => step * power).reduce((best, step) => (off(step) < off(best) ? step : best));
}

/**
 * Cuts the grid into plates. `water` floods everything below that height.
 * The lines lie at round numbers of `measure`, which is so many metres long: a
 * map that is read in feet has other lines than one in metres. `step` counts in it too.
 */
export function cut(grid: Grid, water: number | null = null, step?: number, measure = 1): Land {
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const height of grid.heights) {
    if (height < low) low = height;
    if (height > high) high = height;
  }
  const apart = (step ?? spacing((high - low) / measure)) * measure;
  const heights = framed(grid);
  // A bump of a few cells would stand on the map like a post.
  const smallest = 14;
  const plates: Plate[] = [];
  for (let level = Math.floor(low / apart) * apart + apart; level < high; level += apart) {
    const height = Math.round(level * 1000) / 1000;
    const edges = carriedOn(rings(grid, height, smallest, heights), grid);
    if (!edges.length) continue;
    const { lit, shade } = lighting(edges);
    plates.push({ height, heavy: Math.round(height / apart) % 5 === 0, area: outline(edges, true, true), lit: outline(lit, false, true), shade: outline(shade, false, true) });
  }
  let flooded: Land["water"] = null;
  if (water !== null && water > low) {
    const below = carriedOn(rings({ ...grid, heights: grid.heights.map((height) => -height) }, -water, smallest), grid);
    if (below.length) flooded = { level: water, area: outline(below, true, true) };
  }
  const together = (pick: (plate: Plate) => Outline, some: (plate: Plate) => boolean, closed: boolean) => outline(plates.filter(some).flatMap((plate) => [...pick(plate).parts]), closed, true);
  return {
    grid,
    low,
    high,
    step: apart,
    plates,
    labels: labels(plates, grid, water, measure),
    water: flooded,
    flat: {
      thin: together((plate) => plate.area, (plate) => !plate.heavy, true),
      heavy: together((plate) => plate.area, (plate) => plate.heavy, true),
      lit: together((plate) => plate.lit, () => true, false),
      shade: together((plate) => plate.shade, () => true, false),
    },
  };
}

const shores = rough(71, 3, 0.55);
/**
 * Lets the land run out flat towards the rim, so that no layer ends in a cut.
 * It does so along a wandering line: nothing in nature is as straight as the
 * edge of a grid.
 */
function calmRim(grid: Grid, floor: number): void {
  const { size, heights } = grid;
  const middle = (size - 1) / 2;
  for (let j = 0; j < size; j += 1) {
    const v = (j - middle) / middle;
    for (let i = 0; i < size; i += 1) {
      const u = (i - middle) / middle;
      // From 0 on the rim to 1 in the middle, along a square with round corners.
      const inside = Math.max(0, 1 - (u ** 4 + v ** 4) ** 0.25);
      if (inside >= 0.42) continue;
      const share = soft((inside / 0.3) * (1.25 + clamp(shores(u * 3.1, v * 3.1), -1, 1) * 0.5));
      heights[j * size + i] = floor + (heights[j * size + i] - floor) * share;
    }
  }
}

/** The same land with twice the points, rounded between them, so that contour lines flow. */
export function finer({ size, x, y, cell, heights }: Grid): Grid {
  // Weights of a cubic B-spline: on a point, and halfway between two.
  const on = [1 / 6, 2 / 3, 1 / 6, 0];
  const half = [1 / 48, 23 / 48, 23 / 48, 1 / 48];
  const large = size * 2 - 1;
  const pass = (from: Float32Array, rows: number, strideOut: number, strideIn: number, nextOut: number, nextIn: number, out: Float32Array) => {
    for (let row = 0; row < rows; row += 1) {
      for (let at = 0; at < large; at += 1) {
        const weights = at % 2 ? half : on;
        const first = (at >> 1) - 1;
        let sum = 0;
        for (let tap = 0; tap < 4; tap += 1) sum += weights[tap] * from[row * nextIn + clamp(first + tap, 0, size - 1) * strideIn];
        out[row * nextOut + at * strideOut] = sum;
      }
    }
    return out;
  };
  const wide = pass(heights, size, 1, 1, large, size, new Float32Array(large * size));
  const all = pass(wide, large, large, large, 1, 1, new Float32Array(large * large));
  return { size: large, x, y, cell: cell / 2, heights: all };
}

/** A grid filled from a formula. */
export function gridFrom(height: (x: number, y: number) => number, x: number, y: number, extent: number, size: number, floor: number): Grid {
  const cell = extent / (size - 1);
  const heights = new Float32Array(size * size);
  for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) heights[j * size + i] = height(x + i * cell, y + j * cell);
  const grid = { size, x, y, cell, heights };
  calmRim(grid, floor);
  return grid;
}

export type Known = { readonly x: ArrayLike<number>; readonly y: ArrayLike<number>; readonly z: ArrayLike<number>; readonly count: number };

/** Land that agrees with the known heights and is a plausible guess everywhere else. */
export function estimate(known: readonly Known[], seed: number, size = 172): Grid | null {
  let west = Number.POSITIVE_INFINITY;
  let north = Number.POSITIVE_INFINITY;
  let east = Number.NEGATIVE_INFINITY;
  let south = Number.NEGATIVE_INFINITY;
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const { x, y, z, count } of known) {
    for (let index = 0; index < count; index += 1) {
      west = Math.min(west, x[index]);
      east = Math.max(east, x[index]);
      north = Math.min(north, y[index]);
      south = Math.max(south, y[index]);
      low = Math.min(low, z[index]);
      high = Math.max(high, z[index]);
    }
  }
  if (!Number.isFinite(low)) return null;
  const reach = Math.max(east - west, south - north, 200);
  const extent = reach * 3.4;
  const cell = extent / (size - 1);

  // How high the hills around may be: a route with much climbing lies in high land, and no slope gets absurd.
  const climb = high - low;
  const tall = Math.min(climb * 0.62 + 3, reach * 0.16);
  const shape = rough(seed, 4, 0.42);
  const wide = reach * 0.6;
  // Counted from the middle of what is shown. The middle of the map is that of the whole track, and the hills would tell where the hidden ends lie.
  const [middleX, middleY] = [(west + east) / 2, (north + south) / 2];
  const noise = (px: number, py: number) => shape((px - middleX) / wide, (py - middleY) / wide) * tall;

  const x = middleX - extent / 2;
  const y = middleY - extent / 2;
  // The difference between the recorded heights and the noise, collected on the grid.
  const gap = new Float32Array(size * size);
  const weight = new Float32Array(size * size);
  const drop = (px: number, py: number, difference: number) => {
    const gx = (px - x) / cell;
    const gy = (py - y) / cell;
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    const u = gx - i;
    const v = gy - j;
    for (const [di, dj, share] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]] as const) {
      const at = (j + dj) * size + i + di;
      gap[at] += difference * share;
      weight[at] += share;
    }
  };
  for (const { x: px, y: py, z, count } of known) {
    // Long tracks have many points in one cell, and sparse ones many cells between two points.
    const stride = Math.max(1, Math.floor(count / 6000));
    for (let index = 0; index < count; index += stride) {
      const after = Math.min(count - 1, index + stride);
      const far = Math.hypot(px[after] - px[index], py[after] - py[index]);
      const steps = far > cell * 40 ? 1 : Math.min(80, Math.max(1, Math.ceil(far / (cell * 0.6))));
      for (let step = 0; step < steps; step += 1) {
        const share = step / steps;
        const atX = px[index] + (px[after] - px[index]) * share;
        const atY = py[index] + (py[after] - py[index]) * share;
        drop(atX, atY, z[index] + (z[after] - z[index]) * share - noise(atX, atY));
      }
    }
  }
  const spread = fillGaps(gap, weight, size);
  // Valleys nobody went down into are not dug deep, and never below the sea.
  const depth = climb * 0.3 + 2;
  const bottom = Math.max(low - depth, Math.min(0, low));
  const shallow = (height: number) => (height >= low ? height : low - (low - bottom) * (1 - Math.exp((height - low) / (low - bottom || 1))));
  const heights = new Float32Array(size * size);
  for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) heights[j * size + i] = shallow(spread[j * size + i] + noise(x + i * cell, y + j * cell));
  const grid = { size, x, y, cell, heights };
  calmRim(grid, mix(bottom, low, 0.7));
  return finer(grid);
}

/**
 * Spreads values known in a few cells over all of them: average into coarser
 * and coarser grids until nothing is empty, come back and fill the holes from
 * the coarser grid, then let neighbours settle.
 */
function fillGaps(sums: Float32Array, weights: Float32Array, size: number): Float32Array {
  type Layer = { size: number; value: Float32Array; weight: Float32Array };
  const first: Layer = { size, value: new Float32Array(sums.length), weight: new Float32Array(sums.length) };
  for (let at = 0; at < sums.length; at += 1) {
    if (weights[at] <= 0.02) continue;
    first.value[at] = sums[at] / weights[at];
    first.weight[at] = 1;
  }
  const layers = [first];
  while (layers[layers.length - 1].size > 2) {
    const fine = layers[layers.length - 1];
    const small = Math.ceil(fine.size / 2);
    const coarse: Layer = { size: small, value: new Float32Array(small * small), weight: new Float32Array(small * small) };
    for (let j = 0; j < fine.size; j += 1) {
      for (let i = 0; i < fine.size; i += 1) {
        const from = j * fine.size + i;
        const to = (j >> 1) * small + (i >> 1);
        coarse.value[to] += fine.value[from] * fine.weight[from];
        coarse.weight[to] += fine.weight[from];
      }
    }
    for (let at = 0; at < coarse.value.length; at += 1) {
      if (coarse.weight[at] > 0) coarse.value[at] /= coarse.weight[at];
      coarse.weight[at] = Math.min(1, coarse.weight[at]);
    }
    layers.push(coarse);
  }
  for (let level = layers.length - 2; level >= 0; level -= 1) {
    const fine = layers[level];
    const coarse = layers[level + 1];
    const last = coarse.size - 1;
    for (let j = 0; j < fine.size; j += 1) {
      const cy = clamp(j / 2 - 0.25, 0, last);
      const j0 = Math.min(last, Math.floor(cy));
      const j1 = Math.min(last, j0 + 1);
      const v = cy - j0;
      for (let i = 0; i < fine.size; i += 1) {
        const at = j * fine.size + i;
        if (fine.weight[at] >= 1) continue;
        const cx = clamp(i / 2 - 0.25, 0, last);
        const i0 = Math.min(last, Math.floor(cx));
        const i1 = Math.min(last, i0 + 1);
        const u = cx - i0;
        const value = coarse.value;
        const guess = (value[j0 * coarse.size + i0] * (1 - u) + value[j0 * coarse.size + i1] * u) * (1 - v) + (value[j1 * coarse.size + i0] * (1 - u) + value[j1 * coarse.size + i1] * u) * v;
        fine.value[at] = fine.value[at] * fine.weight[at] + guess * (1 - fine.weight[at]);
      }
    }
  }
  const { value, weight } = first;
  for (let round = 0; round < 36; round += 1) {
    for (let j = 1; j < size - 1; j += 1) {
      for (let i = 1; i < size - 1; i += 1) {
        const at = j * size + i;
        const around = (value[at - 1] + value[at + 1] + value[at - size] + value[at + size]) / 4;
        // Known heights give way a little too, so the land has no crease along the path.
        value[at] += (around - value[at]) * (weight[at] ? 0.12 : 1);
      }
    }
  }
  return value;
}
