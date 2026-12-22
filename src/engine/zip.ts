// Opens the files inside a ZIP. Garmin hands out the original recording packed
// this way, a KMZ is nothing but a KML in such a box, and a phone packs the
// tours of many years into one.
import { ToolError } from "./numbers";

export type Entry = { readonly name: string; readonly bytes: Uint8Array<ArrayBuffer> };
type Listed = { readonly name: string; readonly method: number; readonly at: number; readonly size: number };

export const isZip = (bytes: Uint8Array): boolean => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
const damaged = () => new ToolError("This archive is damaged. Download it again, or unpack it first.");

/** Unpacks a stream and stops as soon as it has become larger than `most`: a small file can hold more than any memory. */
export async function inflate(packed: Blob, format: CompressionFormat, most: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = packed.stream().pipeThrough(new DecompressionStream(format)).getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) {
      await reader.cancel();
      throw new ToolError("Choose a route file no larger than 25 MB.");
    }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** What the table of contents at the end of the archive says. */
function list(bytes: Uint8Array, wanted: RegExp): Listed[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // A comment may stand behind the table, but not more than 64 KB of it.
  let end = bytes.length - 22;
  while (end >= 0 && end > bytes.length - 65_600 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) throw damaged();
  const found: Listed[] = [];
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw damaged();
    const long = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + long));
    if (wanted.test(name) && !/(^|\/)(__MACOSX\/|\.)/.test(name)) found.push({ name, method: view.getUint16(at + 10, true), at: view.getUint32(at + 42, true), size: view.getUint32(at + 20, true) });
    at += 46 + long + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return found;
}

/** The files in the archive whose names fit, unpacked one after the other. */
export async function* unzip(bytes: Uint8Array<ArrayBuffer>, wanted: RegExp, most: number): AsyncGenerator<Entry & { readonly share: number }> {
  const all = list(bytes, wanted);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let room = most;
  for (const [index, { name, method, at, size }] of all.entries()) {
    if (at + 30 > bytes.length || view.getUint32(at, true) !== 0x04034b50) throw damaged();
    const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
    if (start + size > bytes.length || (method !== 0 && method !== 8)) throw damaged();
    const packed = bytes.subarray(start, start + size);
    const open = method === 0 ? new Uint8Array(packed) : await inflate(new Blob([packed]), "deflate-raw", room);
    room -= open.length;
    if (room < 0) throw new ToolError("Choose a route file no larger than 25 MB.");
    yield { name: name.replace(/^.*\//, ""), bytes: open, share: index / all.length };
  }
}
