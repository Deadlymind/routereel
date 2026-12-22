// A scene on a canvas of the page. It draws when something changed, sharp when
// it rests, and quickly while somebody turns the map.
import type { Box, View } from "./camera";
import { type Brush, CanvasSurface } from "./canvas";
import type { Tick } from "./clock";
import { type Bare, drawFrame, drawMap, type Prepared, prepareBare, prepareFrame } from "./draw-frame";
import { landSteps } from "./draw-land";
import { drawPoster, planPoster, type PosterPlan } from "./draw-poster";
import type { Side } from "./draw-route";
import { LandPlates, makeCanvas } from "./plates";
import { type Scene, viewAt } from "./scene";
import type { Surface } from "./surface";

export type Showing = {
  readonly scene: Scene;
  readonly tick: Tick;
  /** A frame of the film is the usual thing. */
  readonly as?: "film" | "poster" | Bare;
  /** The map is being turned: draw fast, not finely. */
  readonly moving?: boolean;
  readonly focus?: number | null;
  readonly marker?: boolean;
  /** Draws something of the page's own on top of the map. */
  readonly over?: (surface: Surface, view: View) => void;
};

export const quiet: Tick = { metres: 0, pause: null, close: 0, finish: 0, begin: 1 };
const numbersOf = (boxes: readonly Box[]) => boxes.flatMap(({ x, y, width, height }) => [x, y, width, height].map(Math.round)).join();

export class Screen {
  private readonly canvas: HTMLCanvasElement;
  private readonly brush: Brush | null;
  private readonly plates: LandPlates;
  private readonly family: string;
  private surface: CanvasSurface | null = null;
  private showing: Showing | null = null;
  private prepared: Prepared | PosterPlan | null = null;
  private scene: Scene | null = null;
  private key = "";
  private sides: readonly (Side | null)[] = [];
  private frame = 0;
  private sketch: { canvas: HTMLCanvasElement | OffscreenCanvas; brush: Brush } | null = null;
  /** Pixels of a turning map for each pixel of the canvas, one way. It follows the speed of the device. */
  private share = 0.6;
  private last = 0;
  /** Called after a picture was drawn in full. */
  onReady: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, family: string) {
    this.canvas = canvas;
    this.brush = canvas.getContext("2d");
    this.family = family;
    this.plates = new LandPlates(family);
  }

  /** Sets the number of pixels. */
  size(width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (this.canvas.width === w && this.canvas.height === h && this.surface) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.surface = this.brush && new CanvasSurface(this.brush, this.family);
    this.prepared = null;
    if (this.showing) this.show(this.showing);
  }

  show(showing: Showing): void {
    this.showing = showing;
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  }

  /** The view of the last picture, to find out what lies under the pointer. */
  view(): View | null {
    const { showing, prepared } = this;
    return showing && prepared ? viewAt(showing.scene, prepared.layout.free, showing.tick, prepared.whole) : null;
  }

  private prepare(surface: CanvasSurface, { scene, as = "film" }: Showing): Prepared | PosterPlan {
    const key = typeof as === "string" ? as : [numbersOf([as.box, ...(as.avoid ?? [])]), as.unit, as.at?.x, as.at?.y, as.at?.across].join(" ");
    if (this.prepared && this.scene === scene && this.key === key) return this.prepared;
    const made = as === "film" ? prepareFrame(surface, scene) : as === "poster" ? planPoster(surface, scene) : prepareBare(surface, scene, as, this.sides);
    this.scene = scene;
    this.key = key;
    this.sides = made.sides;
    this.prepared = made;
    return made;
  }

  private readonly draw = (): void => {
    this.frame = 0;
    const { surface, brush, showing } = this;
    if (!surface || !brush || !showing) return;
    const { scene, tick, as = "film", moving = false, focus, marker, over } = showing;
    const prepared = this.prepare(surface, showing);
    const { layout, whole } = prepared;
    let missing = false;
    const paintLand = (_: unknown, view: View) => {
      if (!moving) {
        this.plates.prepare(scene, whole, surface.width, surface.height, layout.unit);
        missing = !this.plates.work(11);
        if (this.plates.paint(brush, view, tick.close)) return;
      }
      const now = performance.now();
      const gap = now - this.last;
      this.last = now;
      if (moving && gap < 200) this.share = Math.max(0.4, Math.min(1, this.share * (gap < 21 ? 1.03 : gap > 36 ? 0.9 : 1)));
      const share = Math.round(this.share * 20) / 20;
      const width = Math.max(1, Math.round(surface.width * share));
      const height = Math.max(1, Math.round(surface.height * share));
      if (!this.sketch || this.sketch.canvas.width !== width || this.sketch.canvas.height !== height) this.sketch = makeCanvas(width, height);
      const small = new CanvasSurface(this.sketch.brush, this.family);
      const steps = landSteps(small, scene.land, { ...view, scale: view.scale * share, left: view.left * share, top: view.top * share }, scene.sheet, { unit: layout.unit * share, lines: scene.look.lines, heights: false, quick: true });
      while (!steps.next().done);
      brush.imageSmoothingQuality = "medium";
      brush.drawImage(this.sketch.canvas, 0, 0, surface.width, surface.height);
    };
    if (as === "poster") drawPoster(surface, { scene, plan: prepared as PosterPlan, paintLand, focus });
    else {
      const frame = { scene, tick, prepared, paintLand, focus, marker };
      if (as === "film") drawFrame(surface, frame);
      else {
        const view = drawMap(surface, frame);
        over?.(surface, view);
      }
    }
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
