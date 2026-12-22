// The heights on the contour lines. They are writing and not land: which of
// them can be read depends on the way, the names and the edge of the picture.
import { type Box, onScreen, plane, type View } from "./camera";
import { overlap, pinBox } from "./draw-photos";
import { type Cover, type Lettering, nameBox, type Side } from "./draw-route";
import type { Label } from "./land";
import { soft } from "./numbers";
import { hiddenBehind, type Scene } from "./scene";
import { levelInk, tint } from "./sheets";
import type { Surface } from "./surface";

/** How large a height is written, and how far apart two of them are, in units of the picture. */
export const levelSize = 13;
const levelGap = 150;

/** Where a height stands on the picture and how it lies along its line, never upside down. `wide` and `tall` reach from its middle to its sides, `across` and `down` to those of a level box around it. */
export function levelAt(view: View, { x, y, dx, dy, height, written }: Label, unit: number) {
  const [a, b, c, d] = plane(view, height);
  const [left, top] = onScreen(view, { x, y, z: height });
  const slant = Math.atan2(b * dx + d * dy, a * dx + c * dy);
  const angle = slant > Math.PI / 2 ? slant - Math.PI : slant < -Math.PI / 2 ? slant + Math.PI : slant;
  const size = levelSize * unit;
  const wide = size * (written.length * 0.3 + 0.2);
  const tall = size * 0.55;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  return { x: left, y: top, angle, size, wide, tall, across: cos * wide + sin * tall, down: sin * wide + cos * tall };
}

/** Whether the straight line between two points touches a box around the origin that reaches this far to each side. */
function touches(ax: number, ay: number, bx: number, by: number, wide: number, tall: number): boolean {
  let from = 0;
  let to = 1;
  const cut = (start: number, run: number, half: number): boolean => {
    if (Math.abs(run) < 1e-9) return Math.abs(start) <= half;
    const one = (-half - start) / run;
    const other = (half - start) / run;
    from = Math.max(from, Math.min(one, other));
    to = Math.min(to, Math.max(one, other));
    return from <= to;
  };
  return cut(ax, bx - ax, wide) && cut(ay, by - ay, tall);
}

/**
 * The heights that can be read in full, and that say something about the land
 * they stand on. Half a number beside the way, or one that looks out from under
 * a name, is worse than none. On a picture that stands still it is known what
 * `covers` the map, and what the edge would cut.
 */
function readable(surface: Surface, scene: Scene, view: View, lettering: Lettering, sides: readonly (Side | null)[], covers?: readonly Box[]): Set<Label> {
  const { land, look, signs, prints, trace, rival } = scene;
  const chosen = new Set<Label>();
  if (!land) return chosen;
  const { unit } = lettering;
  const rim = levelSize * unit;
  const taken = prints.map((print) => pinBox(view, print, unit));
  // At the end of a line of text a number would read like its next word.
  for (const { x, y, width, height } of covers ?? []) taken.push({ x: x - rim * 2.5, y: y - rim, width: width + rim * 5, height: height + rim * 2 });
  if (look.places) {
    signs.forEach((sign, index) => {
      const side = sides[index];
      const { x, y, left, top, wide, tall } = nameBox(surface, scene, sign, view, lettering, side ?? "right");
      taken.push({ x: x - 16 * unit, y: y - 16 * unit, width: 32 * unit, height: 32 * unit });
      if (side) taken.push({ x: left, y: top, width: wide, height: tall });
    });
  }
  const ways = (rival ? [trace, rival.trace] : [trace]).map(({ count, x, y, z, starts }) => ({ starts, points: Array.from({ length: count }, (_, at) => onScreen(view, { x: x[at], y: y[at], z: z[at] })) }));
  // From the middle of the way to the edge of its rim, or of the marks on it.
  const line = Math.max(look.weight / 2 + 7, look.marks ? 18 : 0) * unit;
  const { labels } = land;
  // Right above a ridge a height of the valley behind it would seem to be that of the ridge. So the land below it on the picture has to be in sight as well.
  const below = (rim * 3.5) / (view.scale * Math.max(0.2, Math.cos(view.tilt)));
  const [behind, tight] = [0, below].map((step) =>
    hiddenBehind({ count: labels.length, x: labels.map(({ x }) => x + Math.sin(view.turn) * step), y: labels.map(({ y }) => y + Math.cos(view.turn) * step), z: labels.map(({ height }) => height) }, land, scene.pose),
  );
  const spots: { readonly x: number; readonly y: number }[] = [];
  labels.forEach((label, index) => {
    if (behind[index] || tight[index]) return;
    const { x, y, angle, size, wide, tall, across, down } = levelAt(view, label, unit);
    if (spots.some((other) => Math.hypot(other.x - x, other.y - y) < levelGap * unit)) return;
    if (covers && Math.min(x - across, y - down, surface.width - x - across, surface.height - y - down) < size) return;
    const box = { x: x - across, y: y - down, width: across * 2, height: down * 2 };
    if (taken.some((other) => overlap(box, other))) return;
    const near = wide + tall + line;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const crossed = ways.some(({ points, starts }) =>
      points.some(([bx, by], at) => {
        if (at === 0 || starts.has(at)) return false;
        const [ax, ay] = points[at - 1];
        if (Math.min(ax, bx) > x + near || Math.max(ax, bx) < x - near || Math.min(ay, by) > y + near || Math.max(ay, by) < y - near) return false;
        // Turned so that the number lies level.
        return touches((ax - x) * cos + (ay - y) * sin, (ay - y) * cos - (ax - x) * sin, (bx - x) * cos + (by - y) * sin, (by - y) * cos - (bx - x) * sin, wide + line, tall + line);
      }),
    );
    if (crossed) return;
    spots.push({ x, y });
    chosen.add(label);
  });
  return chosen;
}

/** A height with room around it: where the whole route is shown, where the camera is close, or in both cases. */
export type Level = { readonly label: Label; readonly far: boolean; readonly near: boolean };

export function levelsFor(surface: Surface, scene: Scene, whole: View, lettering: Lettering, sides: readonly (Side | null)[], covers: readonly Box[]): Level[] {
  const { land, look } = scene;
  if (!land || !look.lines) return [];
  const far = readable(surface, scene, whole, lettering, sides, covers);
  const near = look.camera === "follow" ? readable(surface, scene, { ...whole, scale: whole.scale * look.zoom }, lettering, sides) : far;
  return land.labels.map((label) => ({ label, far: far.has(label), near: near.has(label) })).filter((level) => level.far || level.near);
}

/** Writes the heights. Those that only fit in close by appear on the way there, and like the names they are gone before something cuts them. */
export function drawLevels(surface: Surface, { land, sheet }: Scene, view: View, unit: number, levels: readonly Level[], close: number, covers: readonly Cover[]): void {
  if (!land) return;
  const colour = levelInk(sheet);
  const range = land.high - land.low || 1;
  for (const { label, far, near } of levels) {
    const { x, y, angle, size, across, down } = levelAt(view, label, unit);
    const out = Math.max(across - x, x + across - surface.width, down - y, y + down - surface.height);
    let alpha = (far && near ? 1 : far ? 1 - soft(close) : soft(close)) * (1 - soft((out + size) / size));
    for (const { box, share, depth } of covers) alpha *= 1 - share * soft(Math.min(box.x + box.width - x + across, x + across - box.x, box.y + box.height - y + down, y + down - box.y) / (depth * unit));
    if (alpha < 0.02) continue;
    surface.text(label.written, x - Math.sin(angle) * size * 0.34, y + Math.cos(angle) * size * 0.34, { size, weight: 650, colour, align: "center", halo: tint(sheet, (label.height - land.low) / range), haloWidth: size * 0.5, turn: angle, alpha });
  }
}
