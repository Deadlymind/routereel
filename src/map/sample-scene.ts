"use client";
// The sample route with everything that belongs to it, made once and shared by all maps of the page.
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { makeCanvas } from "@/engine/plates";
import { type Projection, projection } from "@/engine/geo";
import type { Land } from "@/engine/land";
import { askLand } from "@/engine/land-client";
import { nearest, prepare, type Route } from "@/engine/route";
import { sampleMiddle, sampleStops, sampleTrack } from "@/engine/sample";
import { lakeLevel } from "@/engine/sample-land";
import { ground, type Look, type Sign } from "@/engine/scene";
import type { Photograph } from "@/engine/surface";
import type { Stop } from "@/engine/track";

let known: { route: Route; flat: Projection } | null = null;
export function sampleRoute(): { route: Route; flat: Projection } {
  if (!known) {
    const flat = projection(sampleMiddle);
    const { route } = prepare(sampleTrack(), flat);
    if (!route) throw new Error("The sample has no route");
    known = { route, flat };
  }
  return known;
}

let asked: Promise<Land | null> | null = null;
/** The land around the sample. Null until the worker has made it. */
export function useSampleLand(wanted = true): Land | null {
  const [land, setLand] = useState<Land | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    asked ??= askLand({ kind: "sample", water: lakeLevel });
    asked.then((made) => {
      if (active) setLand(made);
    });
    return () => {
      active = false;
    };
  }, [wanted]);
  return land;
}

/** The names of the sample are texts of this app and are translated. Those of a file stay as they are. */
export const sampleNames: Record<string, () => string> = {
  "Car park": () => t("Car park"),
  "Soup hut": () => t("Soup hut"),
  "False summit": () => t("False summit"),
  "Real summit": () => t("Real summit"),
  "Third summit, optional": () => t("Third summit, optional"),
  "Cold lake": () => t("Cold lake"),
};

export function signsFrom(stops: readonly Stop[], flat: Projection["flat"], land: Land | null, sample: boolean): Sign[] {
  return stops.map((stop) => {
    const [x, y] = flat(stop.lat, stop.lon);
    const z = ground(land, x, y, 0);
    return { x, y, z, name: sample ? (sampleNames[stop.name]?.() ?? stop.name) : stop.name, kind: stop.kind, height: land ? z : null };
  });
}
export const sampleSigns = (land: Land | null): Sign[] => signsFrom(sampleStops(), sampleRoute().flat.flat, land, true);

export const startLook: Look = {
  sheet: "Meadow",
  tilt: 0.9,
  turn: 0,
  camera: "follow",
  zoom: 2.2,
  lines: true,
  places: true,
  marks: false,
  ahead: true,
  profile: true,
  colour: "plain",
  legend: true,
  weight: 9,
  figures: ["distance", "height", "tempo"],
};

export type SamplePhoto = { readonly photo: Photograph; readonly blob: Blob; readonly metres: number };
/** Draws the sample photos from the land itself. */
export async function samplePhotographs(land: Land): Promise<SamplePhoto[]> {
  const { drawPanorama, sampleOutlooks } = await import("@/engine/panorama");
  const { CanvasSurface } = await import("@/engine/canvas");
  const made: SamplePhoto[] = [];
  const { route } = sampleRoute();
  for (const outlook of sampleOutlooks(lakeLevel)) {
    const { canvas, brush } = makeCanvas(960, 720);
    drawPanorama(new CanvasSurface(brush, "sans-serif"), land.grid, outlook);
    const blob = canvas instanceof HTMLCanvasElement ? await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.92)) : await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
    if (blob) made.push({ blob, photo: { width: 960, height: 720, bitmap: await createImageBitmap(canvas) }, metres: nearest(route, outlook.x, outlook.y).metres });
  }
  return made;
}
