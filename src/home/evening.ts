// A second made-up track, for the part about privacy: a run that starts and
// ends at a front door, in the valley of the sample.
import { projection } from "@/engine/geo";
import { sampleMiddle } from "@/engine/sample";
import type { Track } from "@/engine/track";

/** The front door, in metres east and south of the middle of the map. */
export const door = [-480, 1720] as const;
// Down the lane, once around the lake, and home.
const bends: readonly (readonly [number, number])[] = [door, [-330, 1700], [-90, 1570], [230, 1430], [640, 1330], [1040, 1090], [1290, 640], [1230, 180], [930, -210], [420, -420], [-160, -390], [-680, -130], [-1010, 330], [-1070, 800], [-930, 1180], [-690, 1400], [-560, 1590], door];

/** A smooth line through all bends (Catmull and Rom). */
function through(points: typeof bends, steps: number): [number, number][] {
  const line: [number, number][] = [];
  for (let at = 0; at < points.length - 1; at += 1) {
    const [a, b, c, d] = [points[Math.max(0, at - 1)], points[at], points[at + 1], points[Math.min(points.length - 1, at + 2)]];
    for (let step = 0; step < steps; step += 1) {
      const u = step / steps;
      const bend = (axis: 0 | 1) => 0.5 * (2 * b[axis] + (c[axis] - a[axis]) * u + (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * u * u + (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * u ** 3);
      line.push([bend(0) + Math.sin(at * 2.3 + u * 5) * 7, bend(1) + Math.cos(at * 1.7 + u * 6) * 7]);
    }
  }
  line[0] = [...door];
  line.push([...door]);
  return line;
}

export function eveningRun(): Track {
  const { globe } = projection(sampleMiddle);
  const spots = through(bends, 22).map(([x, y]) => globe(x, y));
  return { name: "", lat: Float64Array.from(spots, (spot) => spot.lat), lon: Float64Array.from(spots, (spot) => spot.lon), ele: null, time: null, heart: null, pieces: [0] };
}
