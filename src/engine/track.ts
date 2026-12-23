// What a GPS file says, whatever format it came in.
import { distance, type Spot } from "./geo";
import { ToolError } from "./numbers";

/** Points as they were recorded, in order. NaN stands for "not recorded". */
export type Track = {
  readonly name: string;
  readonly lat: Float64Array;
  readonly lon: Float64Array;
  readonly ele: Float32Array | null;
  /** Seconds since 1970. */
  readonly time: Float64Array | null;
  /** Beats per minute. */
  readonly heart: Float32Array | null;
  /** The first point of every piece. Devices begin a new one after a pause. */
  readonly pieces: readonly number[];
};
export type StopKind = "summit" | "hut" | "water" | "place";
/** A named place in the file, or one that someone put on the map. */
export type Stop = Spot & { readonly name: string; readonly kind: StopKind; /** Metres above the sea, where the file says so. */ readonly ele?: number };
export type TrackFile = { readonly tracks: readonly Track[]; readonly stops: readonly Stop[] };

const mostPoints = 250_000;

/** Whether somebody got anywhere in it. */
export function moves({ lat, lon, pieces }: Pick<Track, "lat" | "lon" | "pieces">): boolean {
  const fresh = new Set(pieces);
  for (let at = 1; at < lat.length; at += 1) if (!fresh.has(at) && (lat[at] !== lat[at - 1] || lon[at] !== lon[at - 1])) return true;
  return false;
}

/** A strap that has lost the skin writes a nought. Nobody walks on with that. */
const beating = (heart: number): number => (heart > 0 ? heart : Number.NaN);

/** Nought, nought: the place devices write down before they know where they are. It lies in the open sea, far from any path. */
const nowhere: Spot = { lat: 0, lon: 0 };
const seaAround = 300_000;

/** Collects points while a file is being read. */
export class TrackBuilder {
  name: string;
  private readonly lat: number[] = [];
  private readonly lon: number[] = [];
  private readonly ele: number[] = [];
  private readonly time: number[] = [];
  private readonly heart: number[] = [];
  private pieces: number[] = [];
  private fresh = true;
  /** Points that are no place on Earth, and whether the last one was. */
  private damaged = 0;
  private skipped = false;

  constructor(name = "") {
    this.name = name;
  }

  get count(): number {
    return this.lat.length;
  }

  /** The next point starts a new piece. */
  pause(): void {
    this.fresh = true;
  }

  /** One damaged point among many is left out. It costs nobody the whole recording. */
  add(lat: number, lon: number, ele = Number.NaN, time = Number.NaN, heart = Number.NaN): void {
    this.skipped = !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || Math.abs(ele) > 1_000_000;
    if (this.skipped) {
      this.damaged += 1;
      return;
    }
    if (this.fresh) this.pieces.push(this.lat.length);
    this.fresh = false;
    this.lat.push(lat);
    this.lon.push(lon);
    this.ele.push(ele);
    this.time.push(time);
    this.heart.push(beating(heart));
  }

  /** Fills in what a format says after the position of a point. */
  amend(field: "ele" | "time" | "heart", value: number): void {
    if (this.skipped || !this.lat.length) return;
    this[field][this.lat.length - 1] = field === "heart" ? beating(value) : field === "ele" && Math.abs(value) > 1_000_000 ? Number.NaN : value;
  }

  /** Takes out the points at which the device had not found itself yet. */
  private found(): void {
    const { lat, lon, ele, time, heart } = this;
    const lost = (at: number) => lat[at] === 0 && lon[at] === 0;
    if (!lat.some((_, at) => lost(at)) || lat.some((_, at) => !lost(at) && distance(nowhere, { lat: lat[at], lon: lon[at] }) < seaAround)) return;
    const starts = new Set(this.pieces);
    const pieces: number[] = [];
    let fresh = false;
    let to = 0;
    for (let at = 0; at < lat.length; at += 1) {
      fresh ||= starts.has(at);
      if (lost(at)) continue;
      if (fresh) pieces.push(to);
      fresh = false;
      for (const values of [lat, lon, ele, time, heart]) values[to] = values[at];
      to += 1;
    }
    // Nothing but noughts: then it is not for this to decide.
    if (!to) return;
    for (const values of [lat, lon, ele, time, heart]) values.length = to;
    this.pieces = pieces;
  }

  /** Whether somebody simply went on here: a lap, or a red light, is a mark on one way and not the beginning of another. */
  private goesOn(at: number): boolean {
    const gap = this.time[at] - this.time[at - 1];
    // No recording is faster than an aeroplane. Two files glued together may be.
    return gap >= 0 && gap <= 15 && distance({ lat: this.lat[at - 1], lon: this.lon[at - 1] }, { lat: this.lat[at], lon: this.lon[at] }) <= 300 * Math.max(1, gap);
  }

  /** Null when there is no line in it. */
  build(): Track | null {
    if (this.damaged && this.damaged >= this.lat.length) throw new ToolError("This track contains invalid coordinates.");
    this.found();
    // A piece of one point draws nothing, and neither does one in which nobody moved.
    const long: [from: number, to: number][] = [];
    const starts = this.pieces.filter((from) => from === 0 || !this.goesOn(from));
    starts.forEach((from, index) => {
      const to = starts[index + 1] ?? this.lat.length;
      if (to - from >= 2) long.push([from, to]);
    });
    const moving = long.filter(([from, to]) => {
      for (let at = from + 1; at < to; at += 1) if (this.lat[at] !== this.lat[from] || this.lon[at] !== this.lon[from]) return true;
      return false;
    });
    const keep = moving.length ? moving : long;
    const count = keep.reduce((sum, [from, to]) => sum + to - from, 0);
    if (count < 2) return null;
    if (count > mostPoints) throw new ToolError("Choose a track with 2 to 250,000 points.");
    const pick = <T extends Float32Array | Float64Array>(from: number[], into: T): T => {
      let at = 0;
      for (const [start, end] of keep) for (let index = start; index < end; index += 1, at += 1) into[at] = from[index];
      return into;
    };
    const some = <T extends Float32Array | Float64Array>(values: T): T | null => (values.some((value) => !Number.isNaN(value)) ? values : null);
    let at = 0;
    const pieces = keep.map(([from, to]) => {
      at += to - from;
      return at - (to - from);
    });
    return {
      name: this.name.trim().slice(0, 120),
      lat: pick(this.lat, new Float64Array(count)),
      lon: pick(this.lon, new Float64Array(count)),
      ele: some(pick(this.ele, new Float32Array(count))),
      time: some(pick(this.time, new Float64Array(count))),
      heart: some(pick(this.heart, new Float32Array(count))),
      pieces,
    };
  }
}

/** One stretch of a track as a track of its own. */
export function part(track: Track, piece: number): Track {
  const from = track.pieces[piece];
  const to = track.pieces[piece + 1] ?? track.lat.length;
  return {
    name: track.name,
    lat: track.lat.subarray(from, to),
    lon: track.lon.subarray(from, to),
    ele: track.ele?.subarray(from, to) ?? null,
    time: track.time?.subarray(from, to) ?? null,
    heart: track.heart?.subarray(from, to) ?? null,
    pieces: [0],
  };
}

/** Everything in a file that can be shown: each track, and each piece of a track that has several. */
export type Choice = { readonly track: number; readonly piece: number | null; readonly points: number };
export function choices(file: TrackFile): Choice[] {
  return file.tracks.flatMap((track, index) => [
    { track: index, piece: null, points: track.lat.length },
    ...(track.pieces.length > 1 ? track.pieces.map((from, piece) => ({ track: index, piece, points: (track.pieces[piece + 1] ?? track.lat.length) - from })) : []),
  ]);
}
export const chosen = (file: TrackFile, { track, piece }: Choice): Track => (piece === null ? file.tracks[track] : part(file.tracks[track], piece));

/** The pieces of one outing lie close together. Those of a collection of lines do not. */
function belongsTogether(track: Track): boolean {
  let walked = 0;
  let jumped = 0;
  const starts = new Set(track.pieces);
  for (let index = 1; index < track.lat.length; index += 1) {
    const length = distance({ lat: track.lat[index - 1], lon: track.lon[index - 1] }, { lat: track.lat[index], lon: track.lon[index] });
    if (starts.has(index)) jumped += length;
    else walked += length;
  }
  return jumped <= walked * 0.25;
}

/** What to show first: the longest recording, whole if its pieces belong together. */
export function firstChoice(file: TrackFile): Choice {
  const all = choices(file);
  const whole = all.filter((choice) => choice.piece === null && belongsTogether(file.tracks[choice.track]));
  const single = all.filter((choice) => choice.piece !== null || file.tracks[choice.track].pieces.length === 1);
  return [...whole, ...single].reduce((best, choice) => (choice.points > best.points ? choice : best));
}
