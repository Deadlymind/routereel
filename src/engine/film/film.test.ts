import { describe, expect, it } from "vitest";
import { bitrateFor, coloursOf } from "./encode";
import { type Packet, writeMp4 } from "./mp4";
import { writeWebm } from "./webm";

const packets = (count: number, fps: number, order = (index: number) => index): Packet[] =>
  Array.from({ length: count }, (_, index) => ({ data: Uint8Array.from({ length: 40 + index }, (_unused, at) => (at * 7 + index) & 255), time: Math.round((order(index) * 1e6) / fps), key: index % 60 === 0 }));
const format = { width: 1920, height: 1080, fps: 30, description: Uint8Array.from([1, 100, 0, 40, 255, 225, 0, 0]), colours: null };
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

/** All boxes of an MP4 with where they lie. */
function boxes(bytes: Uint8Array, from = 0, to = bytes.length, path = ""): Map<string, [number, number]> {
  const found = new Map<string, [number, number]>();
  const data = new DataView(bytes.buffer, bytes.byteOffset);
  for (let at = from; at < to; ) {
    const size = data.getUint32(at);
    const name = path + String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (size < 8 || at + size > to) throw new Error(`The box ${name} has a wrong size`);
    found.set(name, [at + 8, at + size]);
    if (/(moov|trak|edts|mdia|minf|dinf|stbl)$/.test(name)) for (const [inner, span] of boxes(bytes, at + 8, at + size, `${name}/`)) found.set(inner, span);
    at += size;
  }
  return found;
}

describe("MP4", () => {
  it("has its index before the pictures, and the index points at them", async () => {
    const all = packets(75, 30);
    const bytes = await bytesOf(writeMp4(all, format));
    const data = new DataView(bytes.buffer);
    const found = boxes(bytes);
    expect([...found.keys()].filter((name) => !name.includes("/"))).toEqual(["ftyp", "moov", "mdat"]);
    const [table] = found.get("moov/trak/mdia/minf/stbl/stco") as [number, number];
    const first = data.getUint32(table + 8);
    expect(first).toBe((found.get("mdat") as [number, number])[0]);
    // Every picture lies where the sizes say it does.
    const [sizes] = found.get("moov/trak/mdia/minf/stbl/stsz") as [number, number];
    expect(data.getUint32(sizes + 8)).toBe(75);
    let at = first;
    all.forEach((packet, index) => {
      const size = data.getUint32(sizes + 12 + index * 4);
      expect([...bytes.subarray(at, at + size)]).toEqual([...packet.data]);
      at += size;
    });
    expect(at).toBe(bytes.length);
  });

  it("says how long it is and which pictures are whole", async () => {
    const bytes = await bytesOf(writeMp4(packets(75, 30), format));
    const data = new DataView(bytes.buffer);
    const found = boxes(bytes);
    const [head] = found.get("moov/mvhd") as [number, number];
    expect(data.getUint32(head + 16) / data.getUint32(head + 12)).toBe(2.5);
    const [keys] = found.get("moov/trak/mdia/minf/stbl/stss") as [number, number];
    expect(data.getUint32(keys + 4)).toBe(2);
    expect(data.getUint32(keys + 12)).toBe(61);
    // Pictures in their natural order need no table of shifts.
    expect(found.has("moov/trak/mdia/minf/stbl/ctts")).toBe(false);
  });

  it("keeps the order of pictures that the encoder stored differently", async () => {
    // I P B B: shown 0, 3, 1, 2.
    const order = [0, 3, 1, 2, 6, 4, 5];
    const bytes = await bytesOf(writeMp4(packets(7, 30, (index) => order[index]), format));
    const data = new DataView(bytes.buffer);
    const [table, end] = boxes(bytes).get("moov/trak/mdia/minf/stbl/ctts") as [number, number];
    const offsets: number[] = [];
    for (let at = table + 8; at < end; at += 8) for (let run = 0; run < data.getUint32(at); run += 1) offsets.push(data.getUint32(at + 4));
    const shift = Math.min(...offsets.map((offset, index) => index * 1000 + offset));
    expect(offsets.map((offset, index) => (index * 1000 + offset - shift) / 1000)).toEqual(order);
  });

  it("names the colours the way the encoder wrote them, or not at all", async () => {
    const plain = String.fromCharCode(...(await bytesOf(writeMp4(packets(3, 30), format))));
    expect(plain).not.toContain("colr");
    const bytes = await bytesOf(writeMp4(packets(3, 30), { ...format, colours: { primaries: 1, transfer: 13, matrix: 6, full: true } }));
    const at = String.fromCharCode(...bytes).indexOf("colrnclx") + 8;
    expect([...bytes.subarray(at, at + 7)]).toEqual([0, 1, 0, 13, 0, 6, 0x80]);
  });

  it("refuses to write a file that no player could open", () => {
    expect(() => writeMp4(packets(3, 30), { ...format, description: null })).toThrow();
  });
});

describe("WebM", () => {
  type Element = { id: number; from: number; to: number; at: number };
  function elements(bytes: Uint8Array, from: number, to: number): Element[] {
    const list: Element[] = [];
    for (let at = from; at < to; ) {
      const start = at;
      const long = Math.clz32(bytes[at]) - 23;
      let id = 0;
      for (let index = 0; index < long; index += 1) id = id * 256 + bytes[at + index];
      at += long;
      const wide = Math.clz32(bytes[at]) - 23;
      let size = bytes[at] & (255 >> wide);
      for (let index = 1; index < wide; index += 1) size = size * 256 + bytes[at + index];
      at += wide;
      if (at + size > to) throw new Error(`Element ${id.toString(16)} is too long`);
      list.push({ id, from: at, to: at + size, at: start });
      at += size;
    }
    return list;
  }
  const number = (bytes: Uint8Array, { from, to }: Element) => bytes.subarray(from, to).reduce((sum, byte) => sum * 256 + byte, 0);

  it("has sizes that fit into each other, and an index that points at the clusters", async () => {
    const all = packets(150, 30);
    const bytes = await bytesOf(writeWebm(all, format));
    const [head, segment] = elements(bytes, 0, bytes.length);
    expect(head.id).toBe(0x1a45dfa3);
    expect(segment.to).toBe(bytes.length);
    const parts = elements(bytes, segment.from, segment.to);
    const clusters = parts.filter((part) => part.id === 0x1f43b675);
    expect(clusters).toHaveLength(3);
    const cues = parts.find((part) => part.id === 0x1c53bb6b) as Element;
    const targets = elements(bytes, cues.from, cues.to).map((point) => {
      const [, positions] = elements(bytes, point.from, point.to);
      return number(bytes, elements(bytes, positions.from, positions.to)[1]);
    });
    expect(targets).toEqual(clusters.map((cluster) => cluster.at - segment.from));
    const pictures = clusters.flatMap((cluster) => elements(bytes, cluster.from, cluster.to).filter((part) => part.id === 0xa3));
    expect(pictures).toHaveLength(150);
    expect([...bytes.subarray(pictures[7].from + 4, pictures[7].to)]).toEqual([...all[7].data]);
  });

  it("names the colours the way the encoder wrote them, or not at all", async () => {
    /** The element with the colours, if the file has one. */
    const colour = (bytes: Uint8Array) => {
      const inside = (parts: Element[], id: number) => {
        const found = parts.find((part) => part.id === id);
        return found ? elements(bytes, found.from, found.to) : [];
      };
      const segment = inside(elements(bytes, 0, bytes.length), 0x18538067);
      return inside(inside(inside(inside(segment, 0x1654ae6b), 0xae), 0xe0), 0x55b0).map((part) => [part.id, number(bytes, part)]);
    };
    expect(colour(await bytesOf(writeWebm(packets(3, 30), format)))).toEqual([]);
    const full = { primaries: 1, transfer: 13, matrix: 1, full: true };
    // Matrix, transfer, primaries, and 2 for the full range.
    expect(colour(await bytesOf(writeWebm(packets(3, 30), { ...format, colours: full })))).toEqual([[0x55b1, 1], [0x55ba, 13], [0x55bb, 1], [0x55b9, 2]]);
    expect(colour(await bytesOf(writeWebm(packets(3, 30), { ...format, colours: { ...full, full: false } }))).at(-1)).toEqual([0x55b9, 1]);
  });
});

it("translates what browsers say about colours", () => {
  expect(coloursOf({ primaries: "bt709", transfer: "iec61966-2-1", matrix: "smpte170m", fullRange: true })).toEqual({ primaries: 1, transfer: 13, matrix: 6, full: true });
  expect(coloursOf({ primaries: null, transfer: null, matrix: null, fullRange: false })).toEqual({ primaries: 2, transfer: 2, matrix: 2, full: false });
  expect(coloursOf(undefined)).toBeNull();
  expect(coloursOf({})).toBeNull();
});

it("asks for more bits for more pixels, but never for more than players take", () => {
  expect(bitrateFor({ width: 1920, height: 1080, fps: 30 })).toBeGreaterThan(8_000_000);
  expect(bitrateFor({ width: 3840, height: 2160, fps: 60 })).toBeLessThanOrEqual(60_000_000);
});
