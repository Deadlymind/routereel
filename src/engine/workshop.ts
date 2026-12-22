// The heavy part of the work, which happens in a worker: guessing the land
// around a route and cutting it into layers.
import { crop, cut, estimate, type Known, type Land } from "./land";
import { sampleGrid } from "./sample-land";

export type Order =
  | { readonly kind: "sample"; readonly water: number | null; readonly step: number; readonly around?: { readonly x: number; readonly y: number; readonly reach: number } }
  | { readonly kind: "route"; readonly known: readonly Known[]; readonly seed: number; readonly water: number | null };

export function makeLand(order: Order): Land | null {
  if (order.kind === "sample") {
    const { around, water, step } = order;
    return cut(around ? crop(sampleGrid(), around.x, around.y, around.reach) : sampleGrid(), water, step);
  }
  const grid = estimate(order.known, order.seed);
  return grid && cut(grid, order.water);
}
