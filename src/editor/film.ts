"use client";
// From the scene to a video file.
import { CanvasSurface } from "@/engine/canvas";
import type { Clock } from "@/engine/clock";
import { drawFrame, prepareFrame } from "@/engine/draw-frame";
import { type Container, containersFor, encodeFilm, recordFilm } from "@/engine/film/encode";
import { LandPlates } from "@/engine/plates";
import { breathe } from "@/engine/read";
import type { Scene } from "@/engine/scene";
import { fontsReady, mapFamily } from "@/map/fonts";

export type Order = { readonly scene: Scene; readonly clock: Clock; readonly width: number; readonly height: number; readonly fps: number; readonly container: Container; readonly signal: AbortSignal; readonly onProgress: (share: number) => void };

export async function makeFilm({ scene, clock, width, height, fps, container, signal, onProgress }: Order): Promise<Blob> {
  await fontsReady(scene.words.lang);
  const family = mapFamily();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const brush = canvas.getContext("2d", { alpha: false });
  if (!brush) throw new Error("No canvas");
  const surface = new CanvasSurface(brush, family);
  const plates = new LandPlates(family, width * height > 2_500_000);
  try {
    const prepared = prepareFrame(surface, scene);
    plates.prepare(scene, prepared.whole, width, height, prepared.layout.unit, prepared.cards);
    while (!plates.work(14)) {
      signal.throwIfAborted();
      await breathe();
    }
    const draw = (seconds: number) => {
      const tick = clock.at(seconds);
      drawFrame(surface, { scene, tick, prepared, paintLand: (_, view) => plates.paint(brush, view, tick.close) });
    };
    const film = { width, height, fps, seconds: clock.total, draw, onProgress, signal };
    const able = await containersFor({ width, height, fps });
    if (able.length) return await encodeFilm({ ...film, canvas, container: able.includes(container) ? container : able[0] });
    return await recordFilm(film, canvas);
  } finally {
    plates.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
