// Reads when and where a photo was taken: the EXIF part of JPEG, HEIC, PNG and WebP files.

export type Shot = {
  /** What the clock of the camera said, as if it stood in UTC. Seconds since 1970. */
  readonly local: number | null;
  /** The same moment in UTC, when the file says so. */
  readonly utc: number | null;
  readonly lat: number | null;
  readonly lon: number | null;
};
export const nothing: Shot = { local: null, utc: null, lat: null, lon: null };

/** Where the TIFF block with the EXIF fields begins. */
function findTiff(bytes: Uint8Array): number {
  const isTiff = (at: number) => (bytes[at] === 0x49 && bytes[at + 1] === 0x49 && bytes[at + 2] === 0x2a && bytes[at + 3] === 0) || (bytes[at] === 0x4d && bytes[at + 1] === 0x4d && bytes[at + 2] === 0 && bytes[at + 3] === 0x2a);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    // JPEG: go from segment to segment until the picture itself begins.
    for (let at = 2; at + 10 < bytes.length; ) {
      if (bytes[at] !== 0xff) return -1;
      const marker = bytes[at + 1];
      if (marker === 0xda || marker === 0xd9) return -1;
      if (marker === 0xff) {
        at += 1;
        continue;
      }
      const size = (bytes[at + 2] << 8) | bytes[at + 3];
      if (marker === 0xe1 && bytes[at + 4] === 0x45 && bytes[at + 5] === 0x78 && bytes[at + 6] === 0x69 && bytes[at + 7] === 0x66 && isTiff(at + 10)) return at + 10;
      at += 2 + size;
    }
    return -1;
  }
  // The others keep it in a box of their own. "Exif", "eXIf" or "EXIF" stands shortly before it.
  for (let at = 0; at + 12 < bytes.length; at += 1) {
    if ((bytes[at] | 0x20) !== 0x65 || (bytes[at + 1] | 0x20) !== 0x78 || (bytes[at + 2] | 0x20) !== 0x69 || (bytes[at + 3] | 0x20) !== 0x66) continue;
    for (const gap of [4, 6, 8, 14]) if (isTiff(at + gap)) return at + gap;
  }
  return -1;
}

type Entry = { type: number; count: number; at: number };

export function readShot(bytes: Uint8Array): Shot {
  const start = findTiff(bytes);
  if (start < 0) return nothing;
  const data = new DataView(bytes.buffer, bytes.byteOffset + start, bytes.byteLength - start);
  const little = bytes[start] === 0x49;
  const sizes = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
  try {
    const directory = (offset: number): Map<number, Entry> => {
      const found = new Map<number, Entry>();
      if (!offset) return found;
      const count = data.getUint16(offset, little);
      for (let index = 0; index < count; index += 1) {
        const at = offset + 2 + index * 12;
        const type = data.getUint16(at + 2, little);
        const values = data.getUint32(at + 4, little);
        const long = (sizes[type] ?? 1) * values;
        found.set(data.getUint16(at, little), { type, count: values, at: long > 4 ? data.getUint32(at + 8, little) : at + 8 });
      }
      return found;
    };
    const text = (entry: Entry | undefined): string => {
      if (!entry || entry.type !== 2) return "";
      let all = "";
      for (let index = 0; index < Math.min(entry.count, 64); index += 1) all += String.fromCharCode(data.getUint8(entry.at + index));
      return all.replace(/\0[\s\S]*$/, "").trim();
    };
    const pointer = (entry: Entry | undefined): number => (entry ? data.getUint32(entry.at, little) : 0);
    /** Degrees, minutes and seconds, or hours, minutes and seconds, each as a fraction. */
    const triple = (entry: Entry | undefined): number | null => {
      if (!entry || entry.type !== 5 || entry.count < 3) return null;
      let sum = 0;
      for (let index = 0; index < 3; index += 1) {
        const below = data.getUint32(entry.at + index * 8 + 4, little);
        if (below) sum += data.getUint32(entry.at + index * 8, little) / below / 60 ** index;
      }
      return sum;
    };
    const main = directory(data.getUint32(4, little));
    const details = directory(pointer(main.get(0x8769)));
    const gps = directory(pointer(main.get(0x8825)));

    const stamp = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(text(details.get(0x9003)) || text(details.get(0x9004)) || text(main.get(0x0132)));
    let local: number | null = null;
    if (stamp) {
      const [year, month, day, hour, minute, second] = stamp.slice(1).map(Number);
      if (year > 1980 && month >= 1 && month <= 12) local = Date.UTC(year, month - 1, day, hour, minute, second) / 1000;
    }
    let utc: number | null = null;
    const zone = /^([+-])(\d\d):(\d\d)/.exec(text(details.get(0x9011)) || text(details.get(0x9010)));
    if (local !== null && zone) utc = local - (zone[1] === "-" ? -1 : 1) * (Number(zone[2]) * 3600 + Number(zone[3]) * 60);
    const day = /^(\d{4}):(\d\d):(\d\d)/.exec(text(gps.get(29)));
    const hours = triple(gps.get(7));
    if (utc === null && day && hours !== null) utc = Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3])) / 1000 + hours * 3600;

    const signed = (value: number | null, mark: string, most: number) => {
      if (value === null || value > most) return null;
      return /^[SW]/i.test(mark) ? -value : value;
    };
    let lat = signed(triple(gps.get(2)), text(gps.get(1)), 90);
    let lon = signed(triple(gps.get(4)), text(gps.get(3)), 180);
    // Some phones write 0, 0 when they do not know.
    if (lat === null || lon === null || (lat === 0 && lon === 0)) {
      lat = null;
      lon = null;
    }
    return { local, utc, lat, lon };
  } catch {
    // An offset that points outside the file: treat the photo as one without data.
    return nothing;
  }
}
