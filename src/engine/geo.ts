// From places on the globe to metres on a flat map, and back.
import { clamp } from "./numbers";

export type Spot = { readonly lat: number; readonly lon: number };

const rad = Math.PI / 180;
const earth = 6_371_008.8;

/** Degrees between -180 and 180, so that a route may cross the date line. */
export const wrap = (degrees: number): number => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** Metres between two places, along the ground. */
export function distance(a: Spot, b: Spot): number {
  const dy = (b.lat - a.lat) * rad;
  const dx = wrap(b.lon - a.lon) * rad;
  const half = Math.sin(dy / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dx / 2) ** 2;
  return 2 * earth * Math.asin(Math.sqrt(clamp(half)));
}

/** The place this many metres east and south of another one. */
export const shifted = ({ lat, lon }: Spot, east: number, south: number): Spot => ({
  lat: lat - south / earth / rad,
  lon: lon + east / (earth * Math.max(0.001, Math.cos(lat * rad))) / rad,
});

export type Projection = {
  /** Metres east and south of the middle of the map. */
  readonly flat: (lat: number, lon: number) => readonly [x: number, y: number];
  readonly globe: (x: number, y: number) => Spot;
};

/** Mercator, scaled so that a metre near the middle of the map is a metre. It keeps the shape of every bend. */
export function projection(middle: Spot): Projection {
  const shrink = Math.max(0.001, Math.cos(middle.lat * rad));
  const across = earth * rad * shrink;
  const tall = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (clamp(lat, -89.5, 89.5) * rad) / 2));
  const start = tall(middle.lat);
  return {
    flat: (lat, lon) => [wrap(lon - middle.lon) * across, -(tall(lat) - start) * earth * shrink],
    globe: (x, y) => ({ lat: (2 * Math.atan(Math.exp(start - y / (earth * shrink))) - Math.PI / 2) / rad, lon: wrap(middle.lon + x / across) }),
  };
}

/** The middle of the smallest box around all places, also when it lies across the date line. */
export function middleOf(tracks: readonly { readonly lat: ArrayLike<number>; readonly lon: ArrayLike<number> }[]): Spot {
  const first = tracks.find((track) => track.lat.length);
  if (!first) return { lat: 0, lon: 0 };
  const origin = first.lon[0];
  let north = -90;
  let south = 90;
  let west = 0;
  let east = 0;
  for (const { lat, lon } of tracks) {
    let along = lat.length ? wrap(lon[0] - origin) : 0;
    for (let index = 0; index < lat.length; index += 1) {
      // Step by step, so that a long way round does not flip to the other side.
      if (index) along += wrap(lon[index] - lon[index - 1]);
      north = Math.max(north, lat[index]);
      south = Math.min(south, lat[index]);
      west = Math.min(west, along);
      east = Math.max(east, along);
    }
  }
  return { lat: (north + south) / 2, lon: wrap(origin + (west + east) / 2) };
}
