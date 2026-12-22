export const metresPerFoot = 0.3048;
const metresPerMile = 1609.344;
/** Metres in one kilometre or one mile. */
export const farOf = (units: "km" | "mi"): number => (units === "km" ? 1000 : metresPerMile);

/** Keeps a number between two others. */
export const clamp = (value: number, low = 0, high = 1): number => Math.max(low, Math.min(high, value));
export const mix = (from: number, to: number, share: number): number => from + (to - from) * share;
/** From 0 to 1 with a soft start and a soft end. */
export const soft = (share: number): number => {
  const at = clamp(share);
  return at * at * (3 - 2 * at);
};
export const softBetween = (from: number, to: number, value: number): number => soft((value - from) / (to - from || 1e-9));

/** Works something out when it is first wanted, and only then. */
export function once<T>(make: () => T): () => T {
  let made: { readonly value: T } | null = null;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}

/** The next round step at or above a number: 1, 2, 5, 10, 20, 25, 50 and so on. */
export function roundStep(value: number, steps: readonly number[] = [1, 2, 2.5, 5, 10]): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(1e-9, value)));
  return power * (steps.find((step) => step * power >= value * 0.999) ?? 10);
}

/** Problems this app explains in its own words. Messages of the browser may contain anything. */
export class ToolError extends Error {}

export const explain = (problem: unknown, fallback: string): string => (problem instanceof ToolError ? problem.message : fallback);
