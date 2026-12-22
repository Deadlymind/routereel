"use client";
// Everything that follows from the project: the visible route, the land, the
// scene and the clock. Each step is only worked out again when something it needs has changed.
import { useEffect, useMemo, useState } from "react";
import { type Clock, clockOf } from "@/engine/clock";
import type { Units } from "@/engine/colour";
import { middleOf, type Projection, projection } from "@/engine/geo";
import type { Land } from "@/engine/land";
import { askLand } from "@/engine/land-client";
import { type Cutting, endsOf, isHidden, metresOf, prepare, type Route, type Zone, zonesFor } from "@/engine/route";
import { sampleMiddle } from "@/engine/sample";
import { makeScene, type Print, type Scene, signsFor, spotOn } from "@/engine/scene";
import type { Photograph } from "@/engine/surface";
import { chosen, type Track } from "@/engine/track";
import { type Words, wordsFor } from "@/engine/words";
import type { Order } from "@/engine/workshop";
import { t } from "@/i18n";
import { sampleCaptions, sampleLand, sampleName, samplePhotos, sampleSigns } from "@/map/sample-scene";
import type { Picture, Project } from "./project";

/** The sample keeps one map, whoever else walks on it. */
const sampleFlat = projection(sampleMiddle);

export type Placed = { readonly picture: Picture; readonly photo: Photograph | null; /** Null when it lies in the part that is kept back. */ readonly metres: number | null; readonly caption: string };
export type Made = {
  readonly track: Track;
  readonly flat: Projection;
  readonly zones: readonly Zone[];
  readonly cutting: Cutting;
  /** What may be shown. Null when the circles cover everything. */
  readonly route: Route | null;
  /** The whole track, for finding places in it. Never drawn when a part is kept back. */
  readonly whole: Route | null;
  /** For what the file knows: heights, times, heart rate. That does not depend on whether the circles leave anything to show. */
  readonly known: Route | null;
  readonly rival: Route | null;
  readonly land: Land | null;
  /** False while the land for the latest change is still being made. */
  readonly landReady: boolean;
  /** False while a photo is still being opened. */
  readonly photosReady: boolean;
  readonly words: Words;
  readonly placed: readonly Placed[];
  readonly title: string;
  readonly note: string;
  readonly scene: Scene | null;
  readonly clock: Clock | null;
};

const titleOf = ({ title, sample, name }: Pick<Project, "title" | "sample" | "name">, track: Track): string => title ?? (sample ? sampleName(track.name) : track.name || name);
const noteOf = ({ note, sample }: Pick<Project, "note" | "sample">): string => note ?? (sample ? t("Trail run") : "");

type Wish = { readonly flat: Projection; readonly units: Units; readonly order: Order | "sample" };
/** Asks for land and keeps the last one on screen until the new one is there. */
function useLand(wish: Wish | null): { land: Land | null; ready: boolean } {
  const [made, setMade] = useState<(Wish & { land: Land | null }) | null>(null);
  useEffect(() => {
    if (!wish) return;
    let active = true;
    const give = (land: Land | null) => {
      if (active) setMade({ ...wish, land });
    };
    // A slider that is being dragged asks many times. Only where it stops counts.
    const timer = setTimeout(() => {
      (wish.order === "sample" ? sampleLand(wish.units) : askLand(wish.order)).then(give, () => give(null));
    }, 90);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [wish]);
  if (!wish) return { land: null, ready: true };
  return { land: made?.flat === wish.flat ? made.land : null, ready: made?.order === wish.order && made.units === wish.units && made.flat === wish.flat };
}

const opened = new WeakMap<Blob, Promise<Photograph | null>>();
function openPhoto(from: Blob | number): Promise<Photograph | null> {
  if (typeof from === "number") return samplePhotos().then((all) => all?.[from]?.photo ?? null);
  let photo = opened.get(from);
  if (!photo) {
    photo = createImageBitmap(from).then(
      (bitmap) => ({ width: bitmap.width, height: bitmap.height, bitmap }),
      () => null,
    );
    opened.set(from, photo);
  }
  return photo;
}

/** The pictures behind the photos, as soon as they are decoded. */
function usePhotographs(pictures: readonly Picture[]): { photographs: ReadonlyMap<Blob | number, Photograph>; ready: boolean } {
  const [made, setMade] = useState<{ of: readonly Picture[]; photographs: ReadonlyMap<Blob | number, Photograph> }>({ of: [], photographs: new Map() });
  useEffect(() => {
    let active = true;
    Promise.all(pictures.map(async ({ from }) => [from, await openPhoto(from).catch(() => null)] as const)).then((all) => {
      if (active) setMade({ of: pictures, photographs: new Map(all.flatMap(([from, photo]) => (photo ? [[from, photo] as const] : []))) });
    });
    return () => {
      active = false;
    };
  }, [pictures]);
  return { photographs: made.photographs, ready: made.of === pictures || !pictures.length };
}

export function useMade(project: Project, lang: string): Made {
  const { file, sample, reverse, hide, radius, chance, seed, water, units, tempo, rhythm, look, seconds, hold, pictures, you, rival } = project;
  const track = useMemo(() => chosen(file, { track: project.track, piece: project.piece, points: 0 }), [file, project.track, project.piece]);
  const opponent = rival?.track ?? null;
  // The map belongs to the first track. A second one is drawn onto it and does not move it.
  const flat = useMemo(() => (sample ? sampleFlat : projection(middleOf([track]))), [sample, track]);
  const zones = useMemo(() => (hide ? zonesFor([...endsOf(track, flat), ...(opponent ? endsOf(opponent, flat) : [])], radius, chance) : []), [hide, radius, chance, track, opponent, flat]);
  const cutting = useMemo(() => prepare(track, flat, { reverse, zones }), [track, flat, reverse, zones]);
  const whole = useMemo(() => prepare(track, flat, { reverse }).route, [track, flat, reverse]);
  const other = useMemo(() => (opponent ? prepare(opponent, flat, { reverse, zones }).route : null), [opponent, flat, reverse, zones]);
  const { route } = cutting;

  const wish = useMemo((): Wish | null => {
    if (sample && !(rival && !rival.sample)) return { flat, units, order: "sample" };
    if (!route?.z) return null;
    const known = [route, other].flatMap((one) => (one?.z ? [{ x: one.x, y: one.y, z: one.z, count: one.count }] : []));
    return { flat, units, order: { kind: "route", known, seed, water, units } };
  }, [sample, rival, flat, route, other, seed, water, units]);
  const { land, ready } = useLand(wish);

  const words = useMemo(() => wordsFor(lang, units, tempo), [lang, units, tempo]);
  const { photographs, ready: photosReady } = usePhotographs(pictures);
  const placed = useMemo((): Placed[] => {
    const captions = lang ? sampleCaptions() : [];
    return pictures.map((picture) => ({
      picture,
      photo: photographs.get(picture.from) ?? null,
      metres: route && metresOf(route, picture.point),
      caption: picture.caption ?? (typeof picture.from === "number" ? captions[picture.from] : ""),
    }));
  }, [pictures, photographs, route, lang]);

  // In the language of the page, so they follow it.
  const title = useMemo(() => (lang ? titleOf(project, track) : ""), [project, track, lang]);
  const note = useMemo(() => (lang ? noteOf(project) : ""), [project, lang]);
  const signs = useMemo(() => {
    if (!lang || !route) return [];
    const open = file.stops.filter((stop) => !isHidden(zones, ...flat.flat(stop.lat, stop.lon)));
    return sample ? sampleSigns(land, open, wish?.order === "sample") : signsFor(open, flat.flat, route, land);
  }, [file, zones, flat, land, wish, sample, lang, route]);
  const names = useMemo((): [string, string] => (lang ? [you ?? t("You"), rival?.name ?? (rival ? sampleName(rival.track.name) || t("The other one") : "")] : ["", ""]), [you, rival, lang]);

  const scene = useMemo(() => {
    if (!route) return null;
    const prints: Print[] = placed.flatMap(({ photo, metres, caption }) => (photo && metres !== null ? [{ ...spotOn(route, land, metres), metres, photo, caption, hold }] : []));
    return makeScene({ route, rival: other && { route: other, names }, land, look: project.as === "poster" ? { ...look, camera: "whole" } : look, signs, prints, title, note, words });
  }, [route, other, names, land, look, project.as, signs, placed, hold, title, note, words]);
  const clock = useMemo(() => (scene ? clockOf(scene.route, seconds, rhythm, scene.prints) : null), [scene, seconds, rhythm]);

  return { track, flat, zones, cutting, route, whole, known: route ?? whole, rival: other, land, landReady: ready, photosReady, words, placed, title, note, scene, clock };
}
