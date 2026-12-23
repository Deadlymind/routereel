// Who is ahead when two recordings of the same tour set off together. No two
// devices measure the same length, so places are compared as shares of the way,
// and at the finish only the time counts.
import { mix } from "./numbers";
import { metresAfter, momentAt, type Route } from "./route";

export type Standing = {
  /** How far the second one has come, on their own way. */
  readonly metres: number;
  /** 0 when they are side by side, 1 or 2 for the one in front. */
  readonly ahead: 0 | 1 | 2;
  /** Until the one behind is where the other one is now. After the finish it is what they lost by. */
  readonly seconds: number;
};

/** Seconds until somebody first came to this share of the way. */
function arrival({ d, t, count, length, duration }: Route, share: number): number {
  if (!t || duration === null) return 0;
  if (share >= 1) return duration;
  const wanted = share * length;
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (d[middle] >= wanted) high = middle;
    else low = middle + 1;
  }
  if (!low) return 0;
  const run = d[low] - d[low - 1];
  return mix(t[low - 1], t[low], run > 0 ? (wanted - d[low - 1]) / run : 1);
}

/**
 * Seconds the second one needs longer than the first, or null when one of them has no times. It is the difference between
 * the times as they are written beside each other: from 28:56 to 36:11 it is 7:15, whatever the parts of a second say.
 */
export const lead = (own: Route, other: Route): number | null => (own.duration === null || other.duration === null ? null : Math.round(other.duration) - Math.round(own.duration));

/** The race at the moment when the first one has come so many metres. */
export function standing(own: Route, other: Route, metres: number): Standing {
  const share = metres / own.length;
  const now = momentAt(own, metres).t;
  // Planned routes have no times. They are walked side by side.
  if (now === null || own.duration === null || other.duration === null) return { metres: share * other.length, ahead: 0, seconds: 0 };
  const there = metresAfter(other, now);
  const theirs = there / other.length;
  const won = share >= 1 ? lead(own, other) : null;
  if (won !== null) return { metres: there, ahead: won > 0 ? 1 : won < 0 ? 2 : 0, seconds: Math.abs(won) };
  const front = share > theirs ? 1 : 2;
  const seconds = front === 1 ? arrival(other, share) - now : arrival(own, theirs) - Math.min(now, other.duration);
  return seconds < 1 ? { metres: there, ahead: 0, seconds: 0 } : { metres: there, ahead: front, seconds };
}
