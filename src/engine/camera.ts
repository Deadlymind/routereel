// Looks at the land from above or at an angle. There is no vanishing point:
// every layer keeps its shape and is only squeezed and raised. That is why one
// contour line can be used flat and in relief without being worked out again.
import { mix } from "./numbers";
import type { Matrix } from "./surface";

export type View = {
  /** Pixels for one metre. */
  readonly scale: number;
  /** Radians away from looking straight down. */
  readonly tilt: number;
  /** Radians the map is turned, clockwise. */
  readonly turn: number;
  /** How many times taller heights are drawn than they are. */
  readonly lift: number;
  /** The height that stays where it is when the map tilts. */
  readonly base: number;
  /** Where the point 0, 0 of the flat map ends up. */
  readonly left: number;
  readonly top: number;
};
export type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
/** The box with so much room around it. */
export const around = ({ x, y, width, height }: Box, beside: number, above = beside): Box => ({ x: x - beside, y: y - above, width: width + beside * 2, height: height + above * 2 });
export type Place = { readonly x: number; readonly y: number; readonly z: number };

type Pose = Pick<View, "tilt" | "turn" | "lift" | "base">;

/** Right and down of a place, in metres on the picture plane. */
function lean({ tilt, turn, lift, base }: Pose, { x, y, z }: Place): [number, number] {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return [x * cos - y * sin, (x * sin + y * cos) * Math.cos(tilt) - (z - base) * lift * Math.sin(tilt)];
}

export function onScreen(view: View, place: Place): [number, number] {
  const [right, down] = lean(view, place);
  return [view.left + right * view.scale, view.top + down * view.scale];
}

/** Moves everything that lies at one height to its place on the picture. */
export function plane(view: View, height: number): Matrix {
  const cos = Math.cos(view.turn) * view.scale;
  const sin = Math.sin(view.turn) * view.scale;
  const squeeze = Math.cos(view.tilt);
  return [cos, sin * squeeze, -sin, cos * squeeze, view.left, view.top - (height - view.base) * view.lift * Math.sin(view.tilt) * view.scale];
}

/** The largest view in which all places fit into the box, with them in its middle. */
export function fit(places: readonly Place[], box: Box, pose: Pose, most = Number.POSITIVE_INFINITY): View {
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const place of places) {
    const [x, y] = lean(pose, place);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const scale = Math.min(box.width / (right - left || 1e-9), box.height / (bottom - top || 1e-9), most);
  return { ...pose, scale, left: box.x + box.width / 2 - ((left + right) / 2) * scale, top: box.y + box.height / 2 - ((top + bottom) / 2) * scale };
}

/** The view with this scale that shows a place at this point of the picture. */
export function aim(pose: Pose, scale: number, place: Place, x: number, y: number): View {
  const [right, down] = lean(pose, place);
  return { ...pose, scale, left: x - right * scale, top: y - down * scale };
}

/** Between two views of the same pose. `place` glides in a straight line, so it never leaves the picture. */
export function between(from: View, to: View, share: number, place: Place): View {
  if (share <= 0) return from;
  if (share >= 1) return to;
  const [x1, y1] = onScreen(from, place);
  const [x2, y2] = onScreen(to, place);
  return aim(from, Math.exp(mix(Math.log(from.scale), Math.log(to.scale), share)), place, mix(x1, x2, share), mix(y1, y2, share));
}
