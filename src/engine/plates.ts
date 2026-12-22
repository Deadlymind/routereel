// The land takes longer to draw than one frame lasts. But there is no vanishing
// point, so a camera that moves along only shifts the picture. The land is
// therefore drawn ahead of time, once for the whole route and once for close by,
// a few layers at a time, and then moved under the marker.
import type { View } from "./camera";
import { type Brush, CanvasSurface } from "./canvas";
import { closeUp } from "./close-up";
import { landSteps } from "./draw-land";
import type { Card } from "./draw-photos";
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
  /** From 0 to 1 while it is being drawn. */
  share: number;
  done: boolean;
};

const same = (one: readonly unknown[], other: readonly unknown[]): boolean => one.length === other.length && one.every((value, at) => value === other[at]);

/** Gives the memory of a plate back now, not when the browser gets around to it: one can take 64 MB, and a slider asks for many. */
function release(plate: Plate | null): void {
  if (!plate) return;
  plate.canvas.width = 0;
  plate.canvas.height = 0;
}

export class LandPlates {
  private far: Plate | null = null;
  private near: Plate | null = null;
  private farKey: unknown[] = [];
  private nearKey: unknown[] = [];
  private paper = "";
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
    return { view, canvas, work: landSteps(new CanvasSurface(brush, this.family), land, view, sheet, { unit, lines: look.lines, heights: true }), share: 0, done: false };
  }

  /** Says what will be needed. Nothing is drawn yet, and nothing at all when it is the same as before. */
  prepare(scene: Scene, whole: View, width: number, height: number, unit: number, cards: readonly (Card | null)[] = []): void {
    const { look, pose, land } = scene;
    const near = look.camera === "follow" ? closeUp(scene, whole, width, height, cards) : null;
    const both = [land, look.sheet, look.lines, pose.tilt, pose.turn, pose.lift, pose.base, width, height];
    const farKey = [...both, whole.scale, whole.left, whole.top];
    const nearKey = near ? [...both, near.view.scale, near.view.left, near.view.top, near.width, near.height] : [];
    this.paper = scene.sheet.tints[0];
    if (!same(farKey, this.farKey)) {
      this.farKey = farKey;
      release(this.far);
      this.far = this.make(scene, whole, unit, width, height);
    }
    if (same(nearKey, this.nearKey)) return;
    this.nearKey = nearKey;
    release(this.near);
    this.near = null;
    if (!near) return;
    const share = Math.min(1, Math.sqrt(this.largest / (near.width * near.height)));
    const { view } = near;
    this.near = this.make(scene, { ...view, scale: view.scale * share, left: view.left * share, top: view.top * share }, unit * share, near.width * share, near.height * share);
  }

  /** Draws for some milliseconds. True once everything is there. */
  work(budget = Number.POSITIVE_INFINITY): boolean {
    const until = performance.now() + budget;
    for (const plate of [this.far, this.near]) {
      while (plate && !plate.done) {
        const step = plate.work.next();
        plate.done = step.done === true;
        plate.share = step.done ? 1 : step.value;
        if (performance.now() >= until) return !this.pending();
      }
    }
    return true;
  }

  /** How much of the land is drawn, from 0 to 1. */
  get share(): number {
    const plates = [this.far, this.near].filter((plate) => plate !== null);
    return plates.reduce((sum, { share }) => sum + share, 0) / (plates.length || 1);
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
    // Until the close one is there, the edge of the far one may come into the picture.
    if (!ready && close > 0) {
      brush.fillStyle = this.paper;
      brush.fillRect(0, 0, brush.canvas.width, brush.canvas.height);
    }
    const share = ready ? soft(clamp(close * 1.6 - 0.35)) : 0;
    if (this.far && share < 1) lay(this.far, 1);
    if (ready && share > 0) lay(ready, share);
    return true;
  }

  close(): void {
    release(this.far);
    release(this.near);
    this.far = null;
    this.near = null;
    this.farKey = [];
    this.nearKey = [];
  }
}
