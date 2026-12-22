// The country around the sample route. It exists nowhere: a horseshoe of a
// ridge around a lake, some neighbours, and noise for everything in between.
import { finer, gridFrom, type Grid } from "./land";
import { crests, rough } from "./noise";
import { soft } from "./numbers";

type Crest = { readonly width: number; readonly points: readonly (readonly [x: number, y: number, height: number])[] };

const floor = 1352;
/** The surface of the lake, in metres. */
export const lakeLevel = 1318;

// Kilometres east and south of the middle of the map.
const chain: readonly Crest[] = [
  // The horseshoe: false summit in the north-west, real summit in the north, windy gap, third top in the east.
  { width: 0.92, points: [[-1.1, 2.05, 1420], [-1.95, 1.15, 1640], [-2.35, 0.1, 1790], [-1.85, -1.0, 2010], [-0.95, -1.5, 1905], [0.15, -1.95, 2260], [1.25, -1.6, 2030], [1.95, -0.85, 1835], [2.4, 0.05, 1990], [2.2, 1.1, 1700], [1.45, 2.0, 1440]] },
  { width: 0.85, points: [[-1.85, -1.0, 2010], [-2.9, -1.7, 1800], [-3.6, -2.7, 1890], [-4.6, -3.6, 1700]] },
  { width: 0.95, points: [[0.15, -1.95, 2260], [0.5, -3.1, 2040], [1.4, -4.1, 2150], [1.1, -5.4, 1950]] },
  { width: 0.9, points: [[2.4, 0.05, 1990], [3.6, -0.5, 1830], [4.6, -1.7, 1980], [5.6, -2.2, 1850]] },
  // Neighbours further off.
  { width: 1.1, points: [[3.9, 2.4, 1640], [5.0, 1.7, 1760], [6.4, 2.2, 1600]] },
  { width: 1.2, points: [[-5.9, 1.4, 1560], [-6.6, 2.9, 1680], [-5.6, 4.4, 1540]] },
  { width: 1.1, points: [[-1.8, 4.6, 1560], [0.4, 5.1, 1640], [2.6, 4.7, 1550]] },
];

/** The nearest place on a crest: how far away it is, and how high. */
function nearest({ points }: Crest, x: number, y: number): [distance: number, height: number] {
  let best = Number.POSITIVE_INFINITY;
  let height = floor;
  for (let index = 1; index < points.length; index += 1) {
    const [ax, ay, a] = points[index - 1];
    const [bx, by, b] = points[index];
    const share = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    const distance = Math.hypot(x - ax - (bx - ax) * share, y - ay - (by - ay) * share);
    if (distance < best) {
      best = distance;
      height = a + (b - a) * share;
    }
  }
  return [best, height];
}

const bends = rough(11, 2);
const bends2 = rough(29, 2);
const gullies = crests(5, 3);
const meadows = rough(43, 3);

/** Metres above the sea, for metres east and south of the middle. */
function sampleHeight(east: number, south: number): number {
  const wideX = east / 1000;
  const wideY = south / 1000;
  // Nothing in nature is straight.
  const x = wideX + bends(wideX * 0.7, wideY * 0.7) * 0.17;
  const y = wideY + bends2(wideX * 0.7, wideY * 0.7) * 0.17;
  let power = 0;
  for (const crest of chain) {
    const [distance, height] = nearest(crest, x, y);
    power += Math.exp(((height - floor) * Math.exp(-((distance / crest.width) ** 1.15))) / 48);
  }
  let height = floor + 48 * Math.log(power / chain.length + 0.3);
  const steep = soft((height - floor) / 380);
  height += (gullies(wideX * 0.95 + 3, wideY * 0.95) - 0.42) * 210 * steep;
  height += meadows(wideX * 0.5, wideY * 0.5) * (18 + 30 * steep);
  // The plain rises slowly on all sides, so everything drains into the lake.
  height += 26 * Math.max(0, Math.hypot(wideX * 0.9, wideY - 0.4) - 2.3);
  // The hollow of the lake.
  const alongX = (wideX - 0.05 + (wideY - 0.35) * 0.35) / 1.02;
  const alongY = (wideY - 0.35 - (wideX - 0.05) * 0.2 + bends(wideX * 1.4 + 5, wideY * 1.4) * 0.16) / 0.72;
  height -= 128 * Math.exp(-((alongX ** 2 + alongY ** 2) ** 1.7));
  return height;
}

const reach = 8000;
let made: Grid | null = null;
/** The country as a grid, ready to be cut into layers. Worked out once. */
export function sampleGrid(): Grid {
  // Out there the plain has risen by about a hundred metres.
  made ??= finer(gridFrom(sampleHeight, -reach, -reach, reach * 2, 150, floor + 108));
  return made;
}
