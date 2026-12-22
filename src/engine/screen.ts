// A scene on a canvas of the page. It draws when something changed, sharp when
// it rests, and quickly while somebody turns the map.
import type { Box } from "./camera";
import { type Brush, CanvasSurface } from "./canvas";
import type { Tick } from "./clock";
import { drawFrame, drawMap, type Prepared, prepareFrame } from "./draw-frame";
import { landSteps } from "./draw-land";
import { LandPlates, makeCanvas } from "./plates";
import { type Scene, viewAt, wholeView } from "./scene";

/** For maps that are a part of the page and not a whole picture: where the route may be, and how large to write. */
export type Bare = { readonly box: Box; readonly unit: number };
export type Showing = {
  readonly scene: Scene;
  readonly tick: Tick;
  readonly bare?: Bare;
  /** The map is being turned: draw fast, not finely. */
  readonly moving?: boolean;
};

export const quiet: Tick = { metres: 0, pause: null, close: 0, finish: 0, begin: 1 };

export class Screen {
  private readonly canvas: HTMLCanvasElement;
  private readonly brush: Brush | null;
  private readonly plates: LandPlates;
  private readonly family: string;
  private surface: CanvasSurface | null = null;
  private showing: Showing | null = null;
  private prepared: Prepared | null = null;
  private scene: Scene | null = null;
  private bareKey = "";
  private frame = 0;
  private sketch: { canvas: HTMLCanvasElement | OffscreenCanvas; brush: Brush } | null = null;
  /** Called after a picture was drawn, with its scene, once nothing is missing any more. */
  onReady: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, family: string) {
    this.canvas = canvas;
    this.brush = canvas.getContext("2d");
    this.family = family;
    this.plates = new LandPlates(family);
  }

  /** Sets the number of pixels. True when it changed. */
  size(width: number, height: number): boolean {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (this.canvas.width === w && this.canvas.height === h && this.surface) return false;
    this.canvas.width = w;
    this.canvas.height = h;
    this.surface = this.brush && new CanvasSurface(this.brush, this.family);
    this.prepared = null;
    if (this.showing) this.show(this.showing);
    return true;
  }

  show(showing: Showing): void {
    this.showing = showing;
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  }

  /** The view of the last picture, to find out what lies under the pointer. */
  view() {
    const { showing, prepared } = this;
    return showing && prepared ? viewAt(showing.scene, prepared.layout.free, showing.tick, prepared.whole) : null;
  }

  private readonly draw = (): void => {
    this.frame = 0;
    const { surface, brush, showing } = this;
    if (!surface || !brush || !showing) return;
    const { scene, tick, bare, moving = false } = showing;
    const bareKey = bare ? [bare.box.x, bare.box.y, bare.box.width, bare.box.height, bare.unit].join() : "";
    if (!this.prepared || this.scene !== scene || bareKey !== this.bareKey) {
      this.scene = scene;
      this.bareKey = bareKey;
      this.prepared = bare
        ? { layout: { unit: bare.unit, free: bare.box, margin: 0, peak: surface.height, foot: surface.height, numbers: surface.height, figures: [] }, whole: wholeView(scene, bare.box) }
        : prepareFrame(surface, scene);
    }
    const { layout, whole } = this.prepared;
    let missing = false;
    const paintLand = (_: unknown, view: ReturnType<typeof viewAt>) => {
      if (!moving) {
        this.plates.prepare(scene, whole, surface.width, surface.height, layout.unit);
        missing = !this.plates.work(11);
        if (this.plates.paint(brush, view, tick.close)) return;
      }
      // Half as many pixels both ways are enough while everything moves.
      const share = moving ? 0.5 : 0.6;
      const width = Math.max(1, Math.round(surface.width * share));
      const height = Math.max(1, Math.round(surface.height * share));
      if (!this.sketch || this.sketch.canvas.width !== width || this.sketch.canvas.height !== height) this.sketch = makeCanvas(width, height);
      const small = new CanvasSurface(this.sketch.brush, this.family);
      const steps = landSteps(small, scene.land, { ...view, scale: view.scale * share, left: view.left * share, top: view.top * share }, scene.sheet, { unit: layout.unit * share, lines: scene.look.lines, heights: false, quick: true });
      while (!steps.next().done);
      brush.imageSmoothingQuality = "medium";
      brush.drawImage(this.sketch.canvas, 0, 0, surface.width, surface.height);
    };
    const frame = { scene, tick, prepared: this.prepared, paintLand };
    if (bare) drawMap(surface, frame);
    else drawFrame(surface, frame);
    if (missing) this.frame = requestAnimationFrame(this.draw);
    else if (!moving) {
      this.sketch = null;
      this.onReady?.();
    }
  };

  close(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.showing = null;
    this.plates.close();
    this.sketch = null;
  }
}
