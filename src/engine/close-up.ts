// How much land has to be drawn ahead for a camera that follows the marker.
import { onScreen, type View } from "./camera";
import type { Card } from "./draw-photos";
import type { Scene } from "./scene";

/** In steps, so that a photo can be moved a little without drawing all the land again. */
const steps = (length: number, size: number) => Math.ceil(Math.max(0, length) / size / 0.08 - 0.01) * 0.08 * size;

/**
 * The land that comes into the picture close by: everything the camera passes,
 * with half a picture around it, and more where it glides aside for a photo.
 */
export function closeUp({ look, rail }: Scene, whole: View, width: number, height: number, cards: readonly (Pick<Card, "dx" | "dy"> | null)[]): { readonly view: View; readonly width: number; readonly height: number } {
  const view: View = { ...whole, scale: whole.scale * look.zoom, left: 0, top: 0 };
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (let at = 0; at < rail.x.length; at += 1) {
    const [x, y] = onScreen(view, { x: rail.x[at], y: rail.y[at], z: rail.z[at] });
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  // Where the marker glides to the right, land from the left comes into the picture, and so on.
  const more = (size: number, glide: (card: Pick<Card, "dx" | "dy">) => number) => steps(Math.max(0, ...cards.map((card) => (card ? glide(card) : 0))), size);
  const west = width * 0.51 + more(width, ({ dx }) => dx);
  const east = width * 0.51 + more(width, ({ dx }) => -dx);
  const north = height * 0.68 + more(height, ({ dy }) => dy);
  const south = height * 0.67 + more(height, ({ dy }) => -dy);
  return { view: { ...view, left: west - left, top: north - top }, width: right - left + west + east, height: bottom - top + north + south };
}
