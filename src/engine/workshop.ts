// The heavy part of the work, which happens in a worker: guessing the land
// around a route and cutting it into layers.
import { cut, estimate, type Known, type Land } from "./land";
import { lakeLevel, sampleGrid } from "./sample-land";

export type Order = { readonly kind: "sample"; readonly water: number | null } | { readonly kind: "route"; readonly known: readonly Known[]; readonly seed: number; readonly water: number | null };

export function makeLand(order: Order): Land | null {
  if (order.kind === "sample") return cut(sampleGrid(), order.water, 40);
  const grid = estimate(order.known, order.seed);
  return grid && cut(grid, order.water);
}
export { lakeLevel };
