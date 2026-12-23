// GPS files and photos for the tests of this app, built in code.
import { crc32, deflateRawSync } from "node:zlib";
import type { Page } from "@playwright/test";
import type { Sample } from "./samples";

export type Spot = { readonly lat: number; readonly lon: number; readonly ele?: number; /** Seconds since 1970. */ readonly time?: number; readonly heart?: number };

export const setOut = Date.UTC(2026, 4, 1, 8) / 1000;
/** Metres from one degree of latitude to the next, near enough for a test. */
const degree = 111_195;

/** Eight kilometres over a hill, one point every ten seconds. Nobody can walk back on it by accident: it runs north-east. */
export const hill = (count = 400, { slower = 1, start = setOut } = {}): Spot[] =>
  Array.from({ length: count }, (_, index) => {
    const share = index / (count - 1);
    return { lat: 46.5 + share * 0.05, lon: 7.9 + share * 0.06 + Math.sin(share * 9) * 0.004, ele: 640 + Math.sin(share * Math.PI) * 520, time: start + index * 10 * slower, heart: Math.round(118 + 40 * Math.sin(share * Math.PI)) };
  });

export const metresBetween = (a: Spot, b: Spot): number => Math.hypot((a.lat - b.lat) * degree, (a.lon - b.lon) * degree * Math.cos((a.lat * Math.PI) / 180));

const point = ({ lat, lon, ele, time, heart }: Spot) =>
  `<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}">${ele === undefined ? "" : `<ele>${ele.toFixed(1)}</ele>`}${time === undefined ? "" : `<time>${new Date(time * 1000).toISOString()}</time>`}${heart === undefined ? "" : `<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${heart}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>`}</trkpt>`;
/** A recording in several parts, as devices write it that were paused or lost their way. */
export const gpxOf = (parts: readonly (readonly Spot[])[], name = "Over the hill", file = "over-the-hill.gpx"): Sample => ({
  name: file,
  mimeType: "application/gpx+xml",
  buffer: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><name>${name}</name>${parts.map((spots) => `<trkseg>${spots.map(point).join("")}</trkseg>`).join("")}</trk></gpx>`),
});
export const gpx = (spots: readonly Spot[], name?: string, file?: string): Sample => gpxOf([spots], name, file);
export const pointsOf = (text: string): Spot[] => [...text.matchAll(/<trkpt lat="([-\d.]+)" lon="([-\d.]+)"/g)].map(([, lat, lon]) => ({ lat: Number(lat), lon: Number(lon) }));

/** Packs files into a ZIP, as phones and websites do. */
export function zip(name: string, files: readonly Sample[]): Sample {
  const parts: Buffer[] = [];
  const table: Buffer[] = [];
  let at = 0;
  for (const { name: title, buffer } of files) {
    const packed = deflateRawSync(buffer);
    const facts = Buffer.alloc(26);
    facts.writeUInt16LE(20, 0);
    facts.writeUInt16LE(8, 4);
    facts.writeUInt32LE(crc32(buffer), 10);
    facts.writeUInt32LE(packed.length, 14);
    facts.writeUInt32LE(buffer.length, 18);
    facts.writeUInt16LE(Buffer.byteLength(title), 22);
    const part = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), facts, Buffer.from(title), packed]);
    const where = Buffer.alloc(14);
    where.writeUInt32LE(at, 10);
    table.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), facts, where, Buffer.from(title));
    parts.push(part);
    at += part.length;
  }
  const list = Buffer.concat(table);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(list.length, 8);
  end.writeUInt32LE(at, 12);
  return { name, mimeType: "application/zip", buffer: Buffer.concat([...parts, list, Buffer.from([0x50, 0x4b, 5, 6]), end]) };
}

/** What a camera writes into a photo: where it stood, and the time on its clock with or without the time zone. */
export type Stamp = { readonly lat?: number; readonly lon?: number; /** Such as "2026:05:01 10:20:00". */ readonly taken?: string; readonly zone?: string };
type Field = { readonly tag: number; readonly type: 2 | 4 | 5; readonly values: string | readonly number[] };

const degrees = (value: number) => [Math.floor(value), Math.floor((value % 1) * 60), (((value % 1) * 60) % 1) * 60];

/** The EXIF block of a JPEG with these fields, in one of the two byte orders. */
export function exifBlock({ lat, lon, taken, zone }: Stamp, little = true): number[] {
  const u16 = (value: number) => (little ? [value & 255, value >> 8] : [value >> 8, value & 255]);
  const u32 = (value: number) => (little ? [...u16(value & 0xffff), ...u16(value >>> 16)] : [...u16(value >>> 16), ...u16(value & 0xffff)]);
  const encode = ({ type, values }: Field): number[] => {
    if (typeof values === "string") return [...[...values].map((sign) => sign.charCodeAt(0)), 0];
    return type === 5 ? values.flatMap((value) => [...u32(Math.round(value * 1000)), ...u32(1000)]) : values.flatMap(u32);
  };
  const directory = (fields: readonly Field[], start: number): number[] => {
    const head = [...u16(fields.length)];
    const tail: number[] = [];
    const after = start + 2 + fields.length * 12 + 4;
    for (const field of [...fields].sort((a, b) => a.tag - b.tag)) {
      const data = encode(field);
      head.push(...u16(field.tag), ...u16(field.type), ...u32(field.values.length + (typeof field.values === "string" ? 1 : 0)));
      if (data.length <= 4) head.push(...data, ...new Array<number>(4 - data.length).fill(0));
      else {
        head.push(...u32(after + tail.length));
        tail.push(...data);
      }
    }
    return [...head, 0, 0, 0, 0, ...tail];
  };
  const details: Field[] = [...(taken ? [{ tag: 0x9003, type: 2, values: taken } as const] : []), ...(zone ? [{ tag: 0x9011, type: 2, values: zone } as const] : [])];
  const place: Field[] =
    lat === undefined || lon === undefined
      ? []
      : [
          { tag: 1, type: 2, values: lat < 0 ? "S" : "N" },
          { tag: 2, type: 5, values: degrees(Math.abs(lat)) },
          { tag: 3, type: 2, values: lon < 0 ? "W" : "E" },
          { tag: 4, type: 5, values: degrees(Math.abs(lon)) },
        ];
  const pointers = (one: number, two: number): Field[] => [
    { tag: 0x8769, type: 4, values: [one] },
    { tag: 0x8825, type: 4, values: [two] },
  ];
  const first = 8 + directory(pointers(0, 0), 8).length;
  const inner = directory(details, first);
  const body = [...(little ? [0x49, 0x49, 0x2a, 0] : [0x4d, 0x4d, 0, 0x2a]), ...u32(8), ...directory(pointers(first, first + inner.length), 8), ...inner, ...directory(place, first + inner.length)];
  const size = body.length + 8;
  return [0xff, 0xe1, size >> 8, size & 255, 0x45, 0x78, 0x69, 0x66, 0, 0, ...body];
}

/** A real JPEG with a sky, a hill and a colour of its own, stamped like the photo of a phone. */
export async function photo(page: Page, name: string, colour: string, stamp: Stamp = {}): Promise<Sample> {
  const data = await page.evaluate(async (hue) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 900;
    const brush = canvas.getContext("2d") as CanvasRenderingContext2D;
    brush.fillStyle = "#cfe3ee";
    brush.fillRect(0, 0, 1200, 900);
    brush.fillStyle = hue;
    brush.beginPath();
    brush.moveTo(0, 700);
    brush.lineTo(420, 260);
    brush.lineTo(760, 560);
    brush.lineTo(940, 420);
    brush.lineTo(1200, 720);
    brush.lineTo(1200, 900);
    brush.lineTo(0, 900);
    brush.fill();
    return canvas.toDataURL("image/jpeg", 0.8).split(",")[1];
  }, colour);
  const bytes = Buffer.from(data, "base64");
  return { name, mimeType: "image/jpeg", buffer: Buffer.concat([bytes.subarray(0, 2), Buffer.from(exifBlock(stamp)), bytes.subarray(2)]) };
}
