// Rolling hills out of nothing: smooth noise that is the same every time for the same seed.

export type Field = (x: number, y: number) => number;

const directions = Array.from({ length: 16 }, (_, index) => [Math.cos((index * Math.PI) / 8), Math.sin((index * Math.PI) / 8)] as const);

/** Values from about -1 to 1, with features about one unit wide. */
export function hills(seed: number): Field {
  const slope = (cellX: number, cellY: number, x: number, y: number) => {
    let hash = Math.imul(cellX, 374_761_393) ^ Math.imul(cellY, 668_265_263) ^ Math.imul(seed | 0, 2_147_483_629);
    hash = Math.imul(hash ^ (hash >>> 13), 1_274_126_177);
    const [dx, dy] = directions[((hash ^ (hash >>> 16)) >>> 0) & 15];
    return dx * x + dy * y;
  };
  const ease = (share: number) => share * share * share * (share * (share * 6 - 15) + 10);
  return (x, y) => {
    const cellX = Math.floor(x);
    const cellY = Math.floor(y);
    const fx = x - cellX;
    const fy = y - cellY;
    const u = ease(fx);
    const v = ease(fy);
    const top = slope(cellX, cellY, fx, fy) * (1 - u) + slope(cellX + 1, cellY, fx - 1, fy) * u;
    const bottom = slope(cellX, cellY + 1, fx, fy - 1) * (1 - u) + slope(cellX + 1, cellY + 1, fx - 1, fy - 1) * u;
    return (top * (1 - v) + bottom * v) * 1.5;
  };
}

/** Hills on hills: each layer is half as wide and about half as high as the one before. */
export function rough(seed: number, layers: number, gain = 0.48): Field {
  const fields = Array.from({ length: layers }, (_, index) => hills(seed + index * 101));
  return (x, y) => {
    let sum = 0;
    let height = 1;
    let turnX = x;
    let turnY = y;
    for (const field of fields) {
      sum += field(turnX, turnY) * height;
      height *= gain;
      // Each layer is turned a little, or the grid behind the noise would show.
      const nextX = turnX * 1.62 + turnY * 1.18 + 17.3;
      turnY = turnY * 1.62 - turnX * 1.18 - 9.1;
      turnX = nextX;
    }
    return sum;
  };
}

/** Sharp crests with gullies between them, from 0 to about 1. */
export function crests(seed: number, layers: number): Field {
  const fields = Array.from({ length: layers }, (_, index) => hills(seed + index * 57));
  return (x, y) => {
    let sum = 0;
    let height = 0.5;
    let weight = 1;
    let turnX = x;
    let turnY = y;
    for (const field of fields) {
      const ridge = (1 - Math.abs(field(turnX, turnY))) ** 2 * weight;
      sum += ridge * height;
      weight = Math.min(1, ridge * 1.7);
      height *= 0.5;
      const nextX = turnX * 1.66 + turnY * 1.12 + 5.7;
      turnY = turnY * 1.66 - turnX * 1.12 - 13.9;
      turnX = nextX;
    }
    return sum;
  };
}
