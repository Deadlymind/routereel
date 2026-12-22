// Colours the line by what happened on it: how steep, how fast, how high, how
// hard the heart worked. Five steps, so that the eye can find them on the map again.
import { roundStep } from "./numbers";
import type { Route } from "./route";

export const measures = ["slope", "speed", "height", "heart"] as const;
export type Measure = (typeof measures)[number];

export type Scale = {
  readonly measure: Measure;
  /** The four borders between the five steps, rising, in the unit of the values below. */
  readonly limits: readonly number[];
  readonly colours: readonly string[];
  /** The step of every point of the route. */
  readonly steps: Uint8Array;
  /** Metres of the route in each step. */
  readonly metres: readonly number[];
};

// One hue from light to dark for "more", two hues around a grey for up and down.
// Checked for even steps of lightness and for contrast on every sheet.
const inks: Record<Measure, { light: readonly string[]; dark: readonly string[] }> = {
  speed: { light: ["#7897cf", "#507ac8", "#2b5cbb", "#11409d", "#092a6c"], dark: ["#4682cc", "#5e9ae7", "#81b4f6", "#afd1fd", "#dfedfe"] },
  height: { light: ["#cb8441", "#ad6922", "#8d510a", "#6b3c05", "#46290b"], dark: ["#9f7932", "#bf8f34", "#dca744", "#f4c677", "#fee8c5"] },
  heart: { light: ["#d7786d", "#cd493e", "#b51716", "#8b090b", "#5c0e0c"], dark: ["#d24c49", "#ef6661", "#f98f87", "#febab4", "#fde5e2"] },
  slope: { light: ["#014b79", "#3e8ec1", "#8b8f88", "#d95737", "#901211"], dark: ["#8bdffa", "#49abd6", "#9aa59b", "#fb784f", "#fec5b2"] },
};

/** The five colours of a measure, on a light or on a dark map. */
export const inksOf = (measure: Measure, dark: boolean): readonly string[] => inks[measure][dark ? "dark" : "light"];

export type Units = "km" | "mi";
export type Tempo = "pace" | "speed";
const mile = 1609.344;
const foot = 0.3048;

/** Between what one measure is written in and what the route stores. */
export function converter(measure: Measure, units: Units, tempo: Tempo): { show: (value: number) => number; store: (shown: number) => number } {
  if (measure === "slope") return { show: (value) => value * 100, store: (shown) => shown / 100 };
  if (measure === "heart") return { show: (value) => value, store: (shown) => shown };
  if (measure === "height") return units === "km" ? { show: (value) => value, store: (shown) => shown } : { show: (value) => value / foot, store: (shown) => shown * foot };
  const far = units === "km" ? 1000 : mile;
  // Minutes for a kilometre or mile, or how many of them in an hour.
  return tempo === "pace" ? { show: (value) => far / Math.max(0.05, value) / 60, store: (shown) => far / (shown * 60) } : { show: (value) => (value * 3600) / far, store: (shown) => (shown * far) / 3600 };
}

export const valuesOf = (route: Route, measure: Measure): Float32Array | null => ({ speed: route.speed, height: route.z, heart: route.heart, slope: route.slope })[measure];

const paces = [5, 10, 15, 30, 60, 120, 300, 600].map((seconds) => seconds / 60);

/** Four round borders that part the values into five steps, all of them in use. */
function borders(sorted: Float32Array, measure: Measure, units: Units, tempo: Tempo): number[] {
  const at = (share: number) => sorted[Math.round((sorted.length - 1) * share)];
  if (measure === "slope") {
    const steep = Math.max(Math.abs(at(0.12)), Math.abs(at(0.88)));
    const [soft, hard] = steep < 0.022 ? [0.01, 0.02] : steep < 0.05 ? [0.015, 0.04] : steep < 0.12 ? [0.03, 0.08] : [0.05, 0.15];
    return [-hard, -soft, soft, hard];
  }
  const { show, store } = converter(measure, units, tempo);
  const shown = [0.14, 0.38, 0.62, 0.86].map((share) => show(at(share))).sort((a, b) => a - b);
  const wide = (shown[3] - shown[0]) / 5;
  // Paces are read in minutes and seconds, everything else in tens.
  const step = measure === "speed" && tempo === "pace" ? ([...paces].reverse().find((one) => one <= wide) ?? paces[0]) : Math.max(measure === "speed" ? 0.5 : 1, roundStep(wide / 2));
  let last = 0;
  return shown
    .map((value) => {
      last = Math.max(last + step, Math.round(value / step) * step);
      return store(last);
    })
    .sort((a, b) => a - b);
}

type Terms = { readonly dark: boolean; readonly units: Units; readonly tempo: Tempo };
const scales = new WeakMap<Route, Map<string, Scale>>();
/** Sorting a long recording takes a while, and a map that is being turned asks for its colours again and again. */
export function scaleOf(route: Route, measure: Measure, terms: Terms): Scale | null {
  const values = valuesOf(route, measure);
  if (!values) return null;
  const known = scales.get(route) ?? new Map<string, Scale>();
  scales.set(route, known);
  const key = [measure, terms.dark, terms.units, terms.tempo].join();
  const scale = known.get(key) ?? parted(route, values, measure, terms);
  known.set(key, scale);
  return scale;
}

function parted(route: Route, values: Float32Array, measure: Measure, { dark, units, tempo }: Terms): Scale {
  const limits = borders(values.slice().sort(), measure, units, tempo);
  const steps = new Uint8Array(route.count);
  for (let at = 0; at < route.count; at += 1) for (const limit of limits) if (values[at] >= limit) steps[at] += 1;

  // A step has to last a little, or the line would look like a barcode.
  const shortest = route.length / 260;
  let from = 0;
  for (let at = 1; at <= route.count; at += 1) {
    if (at < route.count && steps[at] === steps[from]) continue;
    if (from > 0 && route.d[Math.min(at, route.count - 1)] - route.d[from] < shortest) {
      steps.fill(steps[from - 1], from, at);
    }
    from = at;
  }
  const metres = [0, 0, 0, 0, 0];
  for (let at = 1; at < route.count; at += 1) metres[steps[at - 1]] += route.d[at] - route.d[at - 1];
  return { measure, limits, colours: inksOf(measure, dark), steps, metres };
}
