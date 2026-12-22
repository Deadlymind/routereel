// The heavy part of the work, which happens in a worker: guessing the land
// around a route and cutting it into layers.
import type { Units } from "./colour";
import { crop, cut, estimate, type Known, type Land } from "./land";
import { metresPerFoot } from "./numbers";
import { sampleGrid } from "./sample-land";

/** `units` says whether the contour lines lie at round metres or at round feet. */
export type Order = { readonly units: Units; readonly water: number | null } & (
  | { readonly kind: "sample"; readonly step: number; readonly around?: { readonly x: number; readonly y: number; readonly reach: number } }
  | { readonly kind: "route"; readonly known: readonly Known[]; readonly seed: number }
);

export function makeLand(order: Order): Land | null {
  const measure = order.units === "mi" ? metresPerFoot : 1;
  if (order.kind === "sample") {
    const { around, water, step } = order;
    return cut(around ? crop(sampleGrid(), around.x, around.y, around.reach) : sampleGrid(), water, step, measure);
  }
  const grid = estimate(order.known, order.seed);
  return grid && cut(grid, order.water, undefined, measure);
}
