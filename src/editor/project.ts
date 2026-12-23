// What the editor works on, and how a new one begins. Nothing here touches the page.
import type { Rhythm } from "@/engine/clock";
import type { Tempo, Units } from "@/engine/colour";
import { distance, middleOf } from "@/engine/geo";
import type { How } from "@/engine/photos";
import { sampleFile, samplePhotoPoints } from "@/engine/sample";
import { type Look, startLook } from "@/engine/scene";
import { chosen, firstChoice, type Track, type TrackFile } from "@/engine/track";

export const shapes = { "16:9": [16, 9], "1:1": [1, 1], "4:5": [4, 5], "9:16": [9, 16] } as const;
export type Shape = keyof typeof shapes;
/** A sheet of the A series, upright or lying. */
export type Paper = "portrait" | "landscape";
export const ratioOf = ({ as, shape, paper }: Pick<Project, "as" | "shape" | "paper">): number => {
  if (as === "poster") return paper === "portrait" ? 1 / Math.SQRT2 : Math.SQRT2;
  return shapes[shape][0] / shapes[shape][1];
};

export type Picture = {
  readonly id: string;
  /** The photo itself, or the number of one of the sample's. */
  readonly from: Blob | number;
  readonly caption: string | null;
  /** The point of the file at which it was taken. Fractions lie between two points. */
  readonly point: number;
  readonly how: How;
};
export type Rival = { readonly track: Track; readonly name: string | null; readonly sample: boolean };

export type Project = {
  readonly file: TrackFile;
  readonly sample: boolean;
  /** The name of the file without its ending. */
  readonly name: string;
  readonly track: number;
  readonly piece: number | null;
  readonly reverse: boolean;
  /** Whether the start and the finish are kept back, how far around them, and which way the circles are moved. */
  readonly hide: boolean;
  readonly radius: number;
  readonly chance: number;
  /** Decides what the land beside the route looks like. */
  readonly seed: number;
  /** Metres above the sea up to which the land is under water. */
  readonly water: number | null;
  /** Null as long as nobody wrote anything: then the name from the file stands there. */
  readonly title: string | null;
  readonly note: string | null;
  readonly units: Units;
  readonly tempo: Tempo;
  readonly rhythm: Rhythm;
  readonly look: Look;
  readonly as: "film" | "poster";
  readonly shape: Shape;
  readonly paper: Paper;
  readonly seconds: number;
  readonly hold: number;
  readonly pictures: readonly Picture[];
  readonly you: string | null;
  readonly rival: Rival | null;
};

export const limits = { radius: [50, 2000], seconds: [3, 60], hold: [0.5, 8], weight: [3, 16], zoom: [1.2, 6], title: 60, note: 60, runner: 24, pictures: 24 } as const;

/** The name of a track may be a whole sentence. In a race it is cut between two words to what the picture has room for. */
export function shortName(name: string, most: number = limits.runner): string {
  const signs = [...name.trim()];
  return signs.length <= most ? signs.join("") : `${signs.slice(0, most - 1).join("").replace(/\s+\S*$/, "")}…`;
}

/**
 * The same file always gets the same land. The number comes from the point farthest from both ends: made from the
 * first one, it would carry a trace of the front door into the hills of the video.
 */
function seedOf({ lat, lon }: Track): number {
  const last = lat.length - 1;
  const [start, finish] = [0, last].map((at) => ({ lat: lat[at], lon: lon[at] }));
  let best = 0;
  let farthest = -1;
  for (let at = 0; at <= last; at += 1) {
    const here = { lat: lat[at], lon: lon[at] };
    const away = Math.min(distance(start, here), distance(finish, here));
    if (away <= farthest) continue;
    farthest = away;
    best = at;
  }
  return Math.floor(Math.abs(lat[best] * 7919 + lon[best] * 104_729)) % 9973;
}

/** A new project for a file. How the picture looks is kept from the one before; what belongs to the route begins anew. */
export function newProject(file: TrackFile, name: string, before?: Project): Project {
  const { track, piece } = firstChoice(file);
  return {
    file,
    sample: false,
    name,
    track,
    piece,
    reverse: false,
    // Whatever was chosen for the last route: a new one begins and ends in private.
    hide: true,
    radius: before?.radius ?? 200,
    chance: Math.random(),
    seed: seedOf(chosen(file, { track, piece, points: 0 })),
    water: null,
    title: null,
    note: null,
    units: before?.units ?? "km",
    tempo: before?.tempo ?? "pace",
    rhythm: before?.rhythm ?? "even",
    look: { ...(before?.look ?? startLook), turn: 0 },
    as: before?.as ?? "film",
    shape: before?.shape ?? "16:9",
    paper: before?.paper ?? "portrait",
    seconds: before?.seconds ?? 20,
    hold: before?.hold ?? 2.4,
    pictures: [],
    you: null,
    rival: null,
  };
}

export function sampleProject(before?: Project): Project {
  return {
    ...newProject(sampleFile(), "", before),
    sample: true,
    chance: 0.3,
    pictures: samplePhotoPoints.map((point, index) => ({ id: `sample-${index + 1}`, from: index, caption: null, point, how: "place" })),
  };
}

/** Why two tracks cannot race, or null when they can. */
export function tooFar(one: Track, other: Track): number | null {
  const apart = distance(middleOf([one]), middleOf([other]));
  return apart > 100_000 ? apart : null;
}

/** Another track of the same file. What belonged to the first one goes: its photos, its lake, and a rival who was somewhere else. */
export function switched(project: Project, track: number, piece: number | null): Project {
  const { file, pictures, water, rival } = project;
  const next = chosen(file, { track, piece, points: 0 });
  return {
    ...project,
    track,
    piece,
    pictures: track === project.track && piece === project.piece ? pictures : [],
    water: track === project.track ? water : null,
    rival: rival && tooFar(next, rival.track) === null ? rival : null,
    seed: seedOf(next),
  };
}
