// Reads FIT, the format that watches and bike computers record in. Only the
// parts that make a route: positions, heights, times, heart rate and the
// moments when the clock was stopped.
import { ToolError } from "./numbers";
import { type Stop, TrackBuilder, type TrackFile } from "./track";

type Field = { number: number; size: number; type: number };
type Definition = { message: number; little: boolean; fields: Field[]; extra: number; size: number };

/** Seconds from 1970 to the start of FIT time, 31 December 1989. */
const beginning = 631_065_600;
const degrees = 180 / 2 ** 31;

export const isFit = (bytes: Uint8Array): boolean => bytes.length > 14 && String.fromCharCode(...bytes.subarray(8, 12)) === ".FIT";

export function readFit(bytes: Uint8Array): TrackFile {
  const broken = () => new ToolError("This FIT file is damaged. Export it from the device or the app again.");
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const header = bytes[0];
  if (!isFit(bytes) || header < 12) throw broken();
  // The length is written when the recording is closed. A device that ran out of battery left a nought there.
  const long = data.getUint32(4, true);
  const end = long ? Math.min(bytes.length, header + long) : bytes.length;
  const definitions = new Map<number, Definition>();
  const track = new TrackBuilder();
  const stops: Stop[] = [];
  let at = header;
  let clock = 0;

  /** A number, or NaN when the device wrote its sign for "nothing". */
  const read = (offset: number, { size, type }: Field, little: boolean): number => {
    const kind = type & 0x1f;
    if (kind === 1 && size >= 1) return data.getInt8(offset) === 0x7f ? Number.NaN : data.getInt8(offset);
    if ((kind === 0 || kind === 2 || kind === 13) && size >= 1) return bytes[offset] === 0xff ? Number.NaN : bytes[offset];
    if (kind === 3 && size >= 2) return data.getInt16(offset, little) === 0x7fff ? Number.NaN : data.getInt16(offset, little);
    if (kind === 4 && size >= 2) return data.getUint16(offset, little) === 0xffff ? Number.NaN : data.getUint16(offset, little);
    if (kind === 5 && size >= 4) return data.getInt32(offset, little) === 0x7fffffff ? Number.NaN : data.getInt32(offset, little);
    if (kind === 6 && size >= 4) return data.getUint32(offset, little) === 0xffffffff ? Number.NaN : data.getUint32(offset, little);
    return Number.NaN;
  };

  while (at < end) {
    const head = bytes[at];
    at += 1;
    if (!(head & 0x80) && head & 0x40) {
      if (at + 5 > end) break;
      const little = bytes[at + 1] === 0;
      const message = data.getUint16(at + 2, little);
      const count = bytes[at + 4];
      at += 5;
      if (at + count * 3 > end) break;
      const fields = Array.from({ length: count }, (_, index) => ({ number: bytes[at + index * 3], size: bytes[at + index * 3 + 1], type: bytes[at + index * 3 + 2] }));
      at += count * 3;
      let extra = 0;
      if (head & 0x20) {
        const more = bytes[at];
        at += 1;
        for (let index = 0; index < more; index += 1) extra += bytes[at + index * 3 + 1] ?? 0;
        at += more * 3;
      }
      definitions.set(head & 0x0f, { message, little, fields, extra, size: fields.reduce((sum, { size }) => sum + size, extra) });
      continue;
    }
    const definition = definitions.get(head & 0x80 ? (head >> 5) & 3 : head & 0x0f);
    if (!definition) {
      // What came before the damage is still a route.
      if (track.count > 1) break;
      throw broken();
    }
    // A file that breaks off ends in the middle of a point. Half a position would lie anywhere on earth.
    if (at + definition.size > end) break;
    if (head & 0x80) clock += ((head & 31) - (clock & 31) + 32) % 32;
    const found = new Map<number, number>();
    let name = "";
    for (const field of definition.fields) {
      if ((field.type & 0x1f) === 7) name = new TextDecoder().decode(bytes.subarray(at, at + field.size)).replace(/\0[\s\S]*$/, "").trim();
      else {
        const value = read(at, field, definition.little);
        if (!Number.isNaN(value)) found.set(field.number, value);
      }
      at += field.size;
    }
    at += definition.extra;
    const stamp = found.get(253);
    if (stamp !== undefined) clock = stamp;
    if (definition.message === 20) {
      const lat = found.get(0);
      const lon = found.get(1);
      // Without a signal there is no position. The next one carries on the line.
      if (lat === undefined || lon === undefined) continue;
      const height = found.get(78) ?? found.get(2);
      track.add(lat * degrees, lon * degrees, height === undefined ? Number.NaN : height / 5 - 500, clock ? clock + beginning : Number.NaN, found.get(3) ?? Number.NaN);
    } else if (definition.message === 21 && found.get(0) === 0 && (found.get(1) === 1 || found.get(1) === 4)) track.pause();
    else if (definition.message === 32 && name) {
      const lat = found.get(2);
      const lon = found.get(3);
      if (lat !== undefined && lon !== undefined) stops.push({ lat: lat * degrees, lon: lon * degrees, name, kind: found.get(5) === 1 ? "summit" : found.get(5) === 3 ? "water" : "place" });
    }
  }
  const built = track.build();
  return { tracks: built ? [built] : [], stops };
}
