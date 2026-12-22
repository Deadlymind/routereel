// Finds the place of a photo on the route: by its position, else by its time.
import type { Shot } from "./exif";
import { find, nearest, type Route } from "./route";

export type How = "place" | "time" | "hand";
export type Spotted = { readonly metres: number; readonly how: How };

/** Metres a photo may lie beside the line. */
const beside = 400;

/** The metre at which the recording stood at this moment, unless it was not running. */
function metresAtClock(route: Route, utc: number): number | null {
  const { clock, d, count, length } = route;
  if (!clock) return null;
  const falling = clock[count - 1] < clock[0];
  const first = falling ? clock[count - 1] : clock[0];
  const last = falling ? clock[0] : clock[count - 1];
  // A picture at the car park, just before or after, belongs to the way as well.
  if (utc < first - 900 || utc > last + 900) return null;
  const series = falling ? Float64Array.from(clock, (value) => -value) : clock;
  const wanted = falling ? -utc : utc;
  if (wanted <= series[0]) return 0;
  if (wanted >= series[count - 1]) return length;
  const at = Math.min(count - 2, find(series, wanted, count));
  const run = series[at + 1] - series[at];
  return d[at] + (run > 0 ? (wanted - series[at]) / run : 0) * (d[at + 1] - d[at]);
}

/**
 * Cameras without a phone network write their own time and no time zone. The
 * zone is the one in which most photos were taken on the way; if several fit,
 * the one that belongs to the longitude.
 */
export function guessZone(shots: readonly Shot[], route: Route, longitude: number): number {
  const unclear = shots.filter((shot) => shot.utc === null && shot.local !== null);
  if (!route.clock || !unclear.length) return 0;
  const sun = Math.round(longitude / 15) * 3600;
  let best = sun;
  let most = -1;
  for (let quarter = -48; quarter <= 56; quarter += 1) {
    // Few places differ by a quarter of an hour, so whole and half hours go first.
    const zone = quarter * 900;
    const hits = unclear.filter((shot) => metresAtClock(route, (shot.local ?? 0) - zone) !== null).length;
    const score = hits * 1000 - Math.abs(zone - sun) / 3600 - (quarter % 4 === 0 ? 0 : quarter % 2 === 0 ? 3 : 9);
    if (hits && score > most) {
      most = score;
      best = zone;
    }
  }
  return best;
}

/** Where on the route a photo belongs. Null when nothing in the file tells. */
export function spot(shot: Shot, route: Route, flat: (lat: number, lon: number) => readonly [number, number], zone: number): Spotted | null {
  const utc = shot.utc ?? (shot.local === null ? null : shot.local - zone);
  const byTime = utc === null ? null : metresAtClock(route, utc);
  if (shot.lat !== null && shot.lon !== null) {
    const [x, y] = flat(shot.lat, shot.lon);
    // Where the way passes twice, the time decides which of the two it was.
    const { metres, away } = nearest(route, x, y, byTime === null ? undefined : (at) => (Math.abs(at - byTime) / route.length) * 120);
    if (away <= beside) return { metres, how: "place" };
  }
  return byTime === null ? null : { metres: byTime, how: "time" };
}
