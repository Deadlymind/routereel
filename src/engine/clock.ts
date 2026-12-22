// When the marker is where. The way takes the length that was asked for; every
// photo stops the marker, softly, and adds its own time on top.
import { clamp, softBetween } from "./numbers";
import { find, type Route } from "./route";

export type Pause = { readonly metres: number; readonly hold: number };
export type Rhythm = "even" | "real";
export type Tick = {
  readonly metres: number;
  /** The photo being shown and how far its time has run. */
  readonly pause: { readonly index: number; readonly share: number; readonly seconds: number } | null;
  /** 0 shows the whole route, 1 is close to the marker. */
  readonly close: number;
  /** From 0 to 1 while the finished route is shown at the end. */
  readonly finish: number;
  /** From 0 to 1 while the picture opens. */
  readonly begin: number;
};
export type Clock = { readonly total: number; at(seconds: number): Tick; when(metres: number): number };

/** Seconds that slowing down or getting going takes. */
const ramp = 0.35;

/** How the way is spread over time: metres for a share of the walking time, and back. */
function walker(route: Route, rhythm: Rhythm): { metres: (share: number) => number; share: (metres: number) => number } {
  const { length, t, d, count } = route;
  if (rhythm === "even" || !t || !route.duration) return { metres: (share) => share * length, share: (metres) => metres / length };
  // As it was recorded, but a rest does not stop the film: nobody is slower than a stroll.
  const spent = new Float64Array(count);
  for (let at = 1; at < count; at += 1) spent[at] = spent[at - 1] + Math.min(t[at] - t[at - 1], (d[at] - d[at - 1]) / 0.35);
  const all = spent[count - 1] || 1;
  const read = (from: Float64Array, to: Float64Array, wanted: number) => {
    const index = Math.min(count - 2, find(from, wanted, count));
    const run = from[index + 1] - from[index];
    return to[index] + (run > 0 ? ((wanted - from[index]) / run) * (to[index + 1] - to[index]) : 0);
  };
  return { metres: (share) => read(spent, d, clamp(share) * all), share: (metres) => read(d, spent, clamp(metres, 0, length)) / all };
}

export function clockOf(route: Route, seconds: number, rhythm: Rhythm, pauses: readonly Pause[] = []): Clock {
  const open = Math.min(0.9, seconds * 0.05);
  const close = Math.min(2.6, seconds * 0.16);
  const soft = Math.min(ramp, seconds * 0.04);
  // Between the two, at full speed. Speeding up and slowing down cover half the way of full speed.
  const walk = seconds - open - close - soft;
  const { metres: metresOf, share: shareOf } = walker(route, rhythm);

  // Every stop: when the marker would be there without any, and how long it stands. The start and the finish are stops too.
  const inner = pauses.map((pause, index) => ({ index, base: shareOf(pause.metres) * walk, hold: Math.max(0.5, pause.hold) })).sort((a, b) => a.base - b.base || a.index - b.index);
  type Leg = { base: number; to: number; start: number; end: number; ease: number; stop: { index: number; hold: number } | null };
  const legs: Leg[] = [];
  let now = open;
  let base = 0;
  for (const stop of [...inner, null]) {
    const to = stop ? stop.base : walk;
    const way = to - base;
    // Two photos of the same place follow each other without a step in between.
    const ease = Math.min(soft, way / 2);
    legs.push({ base, to, start: now, end: now + way + ease * 2 - (legs.length === 0 || !stop ? ease : 0), ease, stop: stop && { index: stop.index, hold: stop.hold } });
    now = legs[legs.length - 1].end + (stop ? stop.hold - soft * 2 : 0);
    base = to;
  }
  const arrived = now;
  const total = seconds + pauses.reduce((sum, pause) => sum + Math.max(0.5, pause.hold), 0);
  const drift = legs.length ? total - close - arrived : 0;

  /** Walking time that has gone by within a leg: speeding up, steady, slowing down. */
  const within = (leg: Leg, at: number): number => {
    const way = leg.to - leg.base;
    const time = leg.end - leg.start;
    if (time <= 0) return way;
    const share = clamp((at - leg.start) / time) * (way + leg.ease * 2);
    const { ease } = leg;
    if (ease <= 0) return Math.min(way, share);
    if (share < ease * 2) return (share * share) / (ease * 4);
    if (share > way) return way - (way + ease * 2 - share) ** 2 / (ease * 4);
    return share - ease;
  };

  const near = open + (seconds - open - close) * 0.1;
  const zoomIn: readonly [number, number] = [open * 0.35, Math.max(open + 0.5, Math.min(near, open + 1.6))];
  return {
    total,
    at(when) {
      const at = clamp(when, 0, total);
      let metres = route.length;
      let pause: Tick["pause"] = null;
      for (const [index, leg] of legs.entries()) {
        if (at <= leg.end || (!leg.stop && at <= arrived)) {
          metres = metresOf((leg.base + within(leg, at)) / walk);
          break;
        }
        if (!leg.stop) continue;
        const go = legs[index + 1]?.start ?? leg.end;
        if (at < go) {
          metres = metresOf(leg.to / walk);
          pause = { index: leg.stop.index, share: (at - leg.end) / (go - leg.end || 1), seconds: at - leg.end };
          break;
        }
      }
      const far = total - close - drift;
      return {
        metres: clamp(metres, 0, route.length),
        pause,
        begin: softBetween(0, open || 1e-9, at),
        close: softBetween(zoomIn[0], zoomIn[1], at) * (1 - softBetween(far - close * 0.1, far + close * 0.55, at)),
        finish: softBetween(far, far + close * 0.5, at),
      };
    },
    when(metres) {
      const wanted = shareOf(clamp(metres, 0, route.length)) * walk;
      const leg = legs.find((one) => wanted <= one.to + 1e-9) ?? legs[legs.length - 1];
      // The way back through a curve that only rises.
      let low = leg.start;
      let high = leg.end;
      for (let round = 0; round < 40; round += 1) {
        const middle = (low + high) / 2;
        if (leg.base + within(leg, middle) < wanted) low = middle;
        else high = middle;
      }
      return high;
    },
  };
}
