// The land takes longer to draw than one frame lasts. But there is no vanishing
// point, so a camera that moves along only shifts the picture. The land is
// therefore drawn ahead of time, once for the whole route and once for close by,
// a few layers at a time, and then moved under the marker.
import { onScreen, type View } from "./camera";
import { type Brush, CanvasSurface } from "./canvas";
import { landSteps } from "./draw-land";
import { clamp, soft } from "./numbers";
import type { Scene } from "./scene";

/** No more than this many pixels for one plate. Phones refuse larger ones. */
const most = 16_000_000;
/** What a computer can hold, for films larger than full HD. */
const large = 64_000_000;

/** Whether this device really keeps a canvas of that size: those that cannot leave it empty and say nothing. */
let roomy: boolean | null = null;
function hasRoom(): boolean {
  if (roomy !== null) return roomy;
  roomy = false;
  // Phones may close the page when they are asked for this much. They are not asked.
  if (typeof matchMedia !== "function" || matchMedia("(pointer: coarse)").matches) return roomy;
  try {
    const { canvas, brush } = makeCanvas(8000, 8000);
    brush.fillRect(7990, 7990, 10, 10);
    roomy = brush.getImageData(7995, 7995, 1, 1).data[3] === 255;
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Too much for this one.
  }
  return roomy;
}

type Canvas = HTMLCanvasElement | OffscreenCanvas;
export function makeCanvas(width: number, height: number): { canvas: Canvas; brush: Brush } {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const brush = canvas.getContext("2d");
    if (brush) return { canvas, brush };
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const brush = canvas.getContext("2d");
  if (!brush) throw new Error("No canvas");
  return { canvas, brush };
}

type Plate = {
  /** The view the plate was drawn for, measured in the plate's own pixels. */
  readonly view: View;
  readonly canvas: Canvas;
  readonly work: Generator<number>;
  done: boolean;
};

export class LandPlates {
  private far: Plate | null = null;
  private near: Plate | null = null;
  private key: unknown[] = [];
  private readonly family: string;
  private readonly largest: number;

  /** `fine` spends more memory on a sharp picture, where there is some. */
  constructor(family: string, fine = false) {
    this.family = family;
    this.largest = fine && hasRoom() ? large : most;
  }

  private make(scene: Scene, view: View, unit: number, width: number, height: number): Plate {
    const { canvas, brush } = makeCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
    const { land, sheet, look } = scene;
    return { view, canvas, work: landSteps(new CanvasSurface(brush, this.family), land, view, sheet, { unit, lines: look.lines, heights: true }), done: false };
  }

  /** Says what will be needed. Nothing is drawn yet, and nothing at all when it is the same as before. */
  prepare(scene: Scene, whole: View, width: number, height: number, unit: number): void {
    const { look, pose, land, rail } = scene;
    const follow = look.camera === "follow";
    const key = [land, look.sheet, look.lines, pose.tilt, pose.turn, pose.lift, pose.base, whole.scale, whole.left, whole.top, width, height, follow ? look.zoom : 0];
    if (key.length === this.key.length && key.every((one, at) => one === this.key[at])) return;
    this.key = key;
    this.far = this.make(scene, whole, unit, width, height);
    this.near = null;
    if (!follow) return;
    // Everything the camera passes, with half a picture around it.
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
    const wide = right - left + width * 1.02;
    const tall = bottom - top + height * 1.35;
    const share = Math.min(1, Math.sqrt(this.largest / (wide * tall)));
    const moved: View = { ...view, scale: view.scale * share, left: (width * 0.51 - left) * share, top: (height * 0.68 - top) * share };
    this.near = this.make(scene, moved, unit * share, wide * share, tall * share);
  }

  /** Draws for some milliseconds. True once everything is there. */
  work(budget = Number.POSITIVE_INFINITY): boolean {
    const until = performance.now() + budget;
    for (const plate of [this.far, this.near]) {
      while (plate && !plate.done) {
        plate.done = plate.work.next().done === true;
        if (performance.now() >= until) return !this.pending();
      }
    }
    return true;
  }

  private pending(): boolean {
    return Boolean((this.far && !this.far.done) || (this.near && !this.near.done));
  }

  /** Lays the plates under a view. False when there is nothing to show yet. */
  paint(brush: Brush, view: View, close: number): boolean {
    const lay = ({ canvas, view: from }: Plate, alpha: number) => {
      const zoom = view.scale / from.scale;
      brush.globalAlpha = alpha;
      brush.imageSmoothingEnabled = true;
      brush.imageSmoothingQuality = "high";
      brush.setTransform(zoom, 0, 0, zoom, view.left - from.left * zoom, view.top - from.top * zoom);
      brush.drawImage(canvas, 0, 0);
      brush.setTransform(1, 0, 0, 1, 0, 0);
      brush.globalAlpha = 1;
    };
    const ready = this.near?.done ? this.near : null;
    if (!this.far?.done && !ready) return false;
    const share = ready ? soft(clamp(close * 1.6 - 0.35)) : 0;
    if (this.far && share < 1) lay(this.far, 1);
    if (ready && share > 0) lay(ready, share);
    return true;
  }

  /** Gives the memory back. */
  close(): void {
    for (const plate of [this.far, this.near]) {
      if (!plate) continue;
      plate.canvas.width = 0;
      plate.canvas.height = 0;
    }
    this.far = null;
    this.near = null;
    this.key = [];
  }
}
