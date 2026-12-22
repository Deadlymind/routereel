"use client";
// Pictures to keep: the poster as PNG or SVG, one frame of the film as PNG.
import type { Tick } from "@/engine/clock";
import { CanvasSurface } from "@/engine/canvas";
import { drawFrame, type Prepared, prepareFrame } from "@/engine/draw-frame";
import { drawPoster, planPoster } from "@/engine/draw-poster";
import { ToolError } from "@/engine/numbers";
import { LandPlates, makeCanvas } from "@/engine/plates";
import { breathe } from "@/engine/read";
import type { Scene } from "@/engine/scene";
import { SvgSurface } from "@/engine/svg";
import { asAddress, facesFor, fontsReady, mapFamily, posterFamily } from "./fonts";

async function pressed(canvas: HTMLCanvasElement | OffscreenCanvas, type: "image/png" | "image/jpeg", quality?: number): Promise<Blob> {
  const blob = "toBlob" in canvas ? await new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality)) : await canvas.convertToBlob({ type, quality });
  if (!blob) throw new ToolError("The picture could not be made. Choose a smaller size.");
  return blob;
}

/** Some devices take a canvas that is too large and simply never draw on it. */
function holds({ canvas, brush }: ReturnType<typeof makeCanvas>): boolean {
  brush.fillRect(canvas.width - 1, canvas.height - 1, 1, 1);
  const filled = brush.getImageData(canvas.width - 1, canvas.height - 1, 1, 1).data[3] === 255;
  brush.clearRect(canvas.width - 1, canvas.height - 1, 1, 1);
  return filled;
}

export type Still = { readonly scene: Scene; readonly width: number; readonly height: number } & ({ readonly as: "poster" } | { readonly as: "film"; readonly tick: Tick });

type Way = { readonly signal?: AbortSignal; /** Called with a share from 0 to 1. */ readonly onProgress?: (share: number) => void };

/** Draws one picture in full size without holding up the page. */
export async function stillPng(still: Still, { signal, onProgress }: Way = {}): Promise<Blob> {
  const { scene, width, height } = still;
  await fontsReady(scene.words.lang);
  const family = mapFamily();
  const made = makeCanvas(width, height);
  if (!holds(made)) throw new ToolError("The picture could not be made. Choose a smaller size.");
  const { canvas, brush } = made;
  const surface = new CanvasSurface(brush, family);
  const plates = new LandPlates(family, width * height > 2_500_000);
  try {
    const ready = async ({ whole, layout, cards }: Prepared) => {
      plates.prepare(scene, whole, width, height, layout.unit, cards);
      while (!plates.work(14)) {
        signal?.throwIfAborted();
        // Packing the picture takes the rest of the time.
        onProgress?.(plates.share * 0.85);
        await breathe();
      }
      onProgress?.(0.85);
    };
    if (still.as === "poster") {
      const plan = planPoster(surface, scene);
      await ready(plan);
      drawPoster(surface, { scene, plan, paintLand: (_, view) => plates.paint(brush, view, 0) });
    } else {
      const { tick } = still;
      const prepared = prepareFrame(surface, scene);
      await ready(prepared);
      drawFrame(surface, { scene, tick, prepared, paintLand: (_, view) => plates.paint(brush, view, tick.close) });
    }
    return await pressed(canvas, "image/png");
  } finally {
    plates.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** A document has to carry its photos with it. They are small on the poster, so small copies do. */
async function carried(prints: Scene["prints"]): Promise<Scene["prints"]> {
  return Promise.all(
    prints.map(async (print) => {
      const { bitmap, width, height } = print.photo;
      if (!bitmap) return print;
      const share = Math.min(1, 480 / Math.min(width, height));
      const { canvas, brush } = makeCanvas(Math.max(1, Math.round(width * share)), Math.max(1, Math.round(height * share)));
      // A JPEG has no transparency. What was see-through lies on white paper.
      brush.fillStyle = "#ffffff";
      brush.fillRect(0, 0, canvas.width, canvas.height);
      brush.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return { ...print, photo: { width: canvas.width, height: canvas.height, address: await asAddress(await pressed(canvas, "image/jpeg", 0.88)) } };
    }),
  );
}

/** The poster as lines and words, for a printer of any size. */
export async function posterSvg(shown: Scene, width: number, height: number): Promise<Blob> {
  await fontsReady(shown.words.lang);
  const scene = { ...shown, prints: await carried(shown.prints) };
  const { brush } = makeCanvas(1, 1);
  const ruler = new CanvasSurface(brush, mapFamily());
  const surface = new SvgSurface(width, height, {
    family: posterFamily,
    measure: (...text) => ruler.measure(...text),
    title: scene.title || "RouteReel",
  });
  drawPoster(surface, { scene, plan: planPoster(surface, scene) });
  return new Blob([surface.document(await facesFor(surface.written))], { type: "image/svg+xml" });
}
