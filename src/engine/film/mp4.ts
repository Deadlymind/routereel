// Writes an MP4 file around finished H.264 pictures. The index comes first, so
// that a player can begin before everything has arrived.

export type Packet = {
  readonly data: Uint8Array<ArrayBuffer>;
  /** Microseconds at which the picture is shown. */
  readonly time: number;
  readonly key: boolean;
};
/** How the encoder wrote the colours down, in the numbers of ITU-T H.273. */
export type Colours = { readonly primaries: number; readonly transfer: number; readonly matrix: number; readonly full: boolean };
export type FilmFormat = {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly description: Uint8Array | null;
  /** Null when the encoder does not say. Then the file does not either, and the pictures speak for themselves. */
  readonly colours: Colours | null;
};

const bytes = (...values: number[]) => Uint8Array.from(values);
const u16 = (value: number) => bytes(value >> 8, value);
const u32 = (value: number) => bytes(value >>> 24, value >>> 16, value >>> 8, value);
const text = (value: string) => Uint8Array.from(value, (sign) => sign.charCodeAt(0));

export function together(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
const box = (name: string, ...parts: Uint8Array[]) => {
  const size = parts.reduce((sum, part) => sum + part.length, 8);
  return together([u32(size), text(name), ...parts]);
};
/** A box that begins with its version and flags. */
const full = (name: string, version: number, flags: number, ...parts: Uint8Array[]) => box(name, u32(version * 2 ** 24 + flags), ...parts);
const table = (rows: readonly (readonly number[])[]) => {
  const width = rows[0]?.length ?? 0;
  const data = new DataView(new ArrayBuffer(4 + rows.length * width * 4));
  data.setUint32(0, rows.length);
  rows.forEach((row, index) => {
    row.forEach((value, column) => {
      data.setUint32(4 + (index * width + column) * 4, value);
    });
  });
  return new Uint8Array(data.buffer);
};
const matrix = together([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));

/** The same value several times in a row is written once, with a count. */
function runs(values: readonly number[]): [number, number][] {
  const rows: [number, number][] = [];
  for (const value of values) {
    const last = rows[rows.length - 1];
    if (last && last[1] === value) last[0] += 1;
    else rows.push([1, value]);
  }
  return rows;
}

export function writeMp4(packets: readonly Packet[], { width, height, fps, description, colours }: FilmFormat): Blob {
  if (!description) throw new Error("The encoder gave no description");
  const step = 1000;
  const clock = fps * step;
  // Pictures may be stored in another order than they are shown in.
  const shown = packets.map((packet) => Math.round((packet.time * fps) / 1e6) * step);
  const shift = Math.max(0, ...shown.map((time, index) => index * step - time));
  const offsets = shown.map((time, index) => time - index * step + shift);
  const long = packets.length * step;

  const sample = box(
    "avc1",
    new Uint8Array(6), u16(1), new Uint8Array(16), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1), new Uint8Array(32), u16(24), u16(0xffff),
    box("avcC", description),
    ...(colours ? [box("colr", text("nclx"), u16(colours.primaries), u16(colours.transfer), u16(colours.matrix), bytes(colours.full ? 0x80 : 0))] : []),
    box("pasp", u32(1), u32(1)),
  );
  const keys = packets.flatMap((packet, index) => (packet.key ? [[index + 1]] : []));
  const sizes = new DataView(new ArrayBuffer(8 + packets.length * 4));
  sizes.setUint32(4, packets.length);
  packets.forEach((packet, index) => {
    sizes.setUint32(8 + index * 4, packet.data.length);
  });
  const index = (start: number) =>
    box(
      "stbl",
      full("stsd", 0, 0, u32(1), sample),
      full("stts", 0, 0, table([[packets.length, step]])),
      full("stss", 0, 0, table(keys)),
      ...(shift || offsets.some(Boolean) ? [full("ctts", 0, 0, table(runs(offsets)))] : []),
      full("stsc", 0, 0, table([[1, packets.length, 1]])),
      full("stsz", 0, 0, new Uint8Array(sizes.buffer)),
      full("stco", 0, 0, table([[start]])),
    );
  const movie = (start: number) =>
    box(
      "moov",
      full("mvhd", 0, 0, u32(0), u32(0), u32(clock), u32(long), u32(0x10000), u16(0x100), new Uint8Array(10), matrix, new Uint8Array(24), u32(2)),
      box(
        "trak",
        full("tkhd", 0, 3, u32(0), u32(0), u32(1), u32(0), u32(long), new Uint8Array(8), u16(0), u16(0), u16(0), u16(0), matrix, u32(width * 65536), u32(height * 65536)),
        box("edts", full("elst", 0, 0, u32(1), u32(long), u32(shift), u32(0x10000))),
        box(
          "mdia",
          full("mdhd", 0, 0, u32(0), u32(0), u32(clock), u32(long), u16(0x55c4), u16(0)),
          full("hdlr", 0, 0, u32(0), text("vide"), new Uint8Array(12), text("Video\0")),
          box("minf", full("vmhd", 0, 1, new Uint8Array(8)), box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))), index(start)),
        ),
      ),
    );
  const head = box("ftyp", text("isom"), u32(0x200), text("isomiso2avc1mp41"));
  const start = head.length + movie(0).length + 8;
  const size = packets.reduce((sum, packet) => sum + packet.data.length, 8);
  return new Blob([head, movie(start), u32(size), text("mdat"), ...packets.map((packet) => packet.data)], { type: "video/mp4" });
}
