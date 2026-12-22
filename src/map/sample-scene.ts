"use client";
// The sample route with everything that belongs to it, made once and shared by all maps of the page.
import { useEffect, useState } from "react";
import type { Units } from "@/engine/colour";
import { type Projection, projection } from "@/engine/geo";
import type { Land } from "@/engine/land";
import { askLand } from "@/engine/land-client";
import { makeCanvas } from "@/engine/plates";
import { metresOf, prepare, type Route } from "@/engine/route";
import { sampleMiddle, samplePhotoPoints, sampleStops, sampleTrack } from "@/engine/sample";
import { lakeLevel } from "@/engine/sample-land";
import { type Print, type Sign, signsFor, spotOn } from "@/engine/scene";
import type { Photograph } from "@/engine/surface";
import type { Stop } from "@/engine/track";
import { t } from "@/i18n";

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

/** Something that is made once for the whole page and then shared. Null until it is there. */
function useShared<T>(make: (() => Promise<T | null>) | null): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    if (!make) return;
    let active = true;
    make()
      .then((made) => {
        if (active) setValue(made);
      })
      // Without it the map is drawn flat, or the photos are missing. Nothing else depends on it.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [make]);
  return value;
}

const wide = new Map<Units, Promise<Land | null>>();
/** The land around the sample, with a line every 40 metres or every 100 feet. */
export function sampleLand(units: Units = "km"): Promise<Land | null> {
  let land = wide.get(units);
  if (!land) {
    land = askLand({ kind: "sample", water: lakeLevel, units, step: units === "mi" ? 100 : 40 });
    wide.set(units, land);
  }
  return land;
}
export const useSampleLand = (wanted = true): Land | null => useShared(wanted ? sampleLand : null);

/** The names of the sample are texts of this app and are translated. Those of a file stay as they are. */
const names: Record<string, () => string> = {
  "The ridge loop": () => t("The ridge loop"),
  "The shepherd's dog": () => t("The shepherd's dog"),
  "Car park": () => t("Car park"),
  "Soup hut": () => t("Soup hut"),
  "False summit": () => t("False summit"),
  "Real summit": () => t("Real summit"),
  "Third summit, optional": () => t("Third summit, optional"),
  "Cold lake": () => t("Cold lake"),
};
export const sampleName = (name: string): string => names[name]?.() ?? name;

/** The signs along the sample route. `known` says that the land is that of the sample and not a guess. */
export function sampleSigns(land: Land | null, stops: readonly Stop[] = sampleStops(), known = true): Sign[] {
  const { route, flat } = sampleRoute();
  return signsFor(stops, flat.flat, route, land, known).map((sign) => ({ ...sign, name: sampleName(sign.name) }));
}

export type SamplePhoto = { readonly photo: Photograph; readonly blob: Blob; readonly metres: number };
/** Draws the sample photos from the land itself. */
async function drawPhotos(land: Land): Promise<SamplePhoto[]> {
  const { drawPanorama, sampleOutlooks } = await import("@/engine/panorama");
  const { CanvasSurface } = await import("@/engine/canvas");
  const { route } = sampleRoute();
  const made: SamplePhoto[] = [];
  for (const [index, outlook] of sampleOutlooks(lakeLevel).entries()) {
    const { canvas, brush } = makeCanvas(960, 720);
    drawPanorama(new CanvasSurface(brush, "sans-serif"), land.grid, outlook);
    const blob = "toBlob" in canvas ? await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.92)) : await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
    if (blob) made.push({ blob, photo: { width: 960, height: 720, bitmap: await createImageBitmap(canvas) }, metres: metresOf(route, samplePhotoPoints[index]) ?? 0 });
  }
  return made;
}
let shot: Promise<SamplePhoto[]> | null = null;
export const samplePhotos = async (): Promise<SamplePhoto[] | null> => {
  const land = await sampleLand();
  if (!land) return null;
  shot ??= drawPhotos(land);
  return shot;
};
export const useSamplePhotos = (wanted = true): SamplePhoto[] | null => useShared(wanted ? samplePhotos : null);

export const sampleCaptions = (): string[] => [t("Last soup before the top"), t("The real one this time"), t("Optional, they said")];
export function samplePrints(photos: readonly SamplePhoto[], land: Land | null, hold: number): Print[] {
  const captions = sampleCaptions();
  const { route } = sampleRoute();
  return photos.map(({ photo, metres }, index) => ({ ...spotOn(route, land, metres), metres, photo, caption: captions[index] ?? "", hold }));
}
