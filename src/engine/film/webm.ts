// Writes a WebM file around finished VP9 pictures, with an index to jump by.
import { type FilmFormat, type Packet, together } from "./mp4";

function id(value: number): Uint8Array {
  const all: number[] = [];
  for (let rest = value; rest > 0; rest = Math.floor(rest / 256)) all.unshift(rest % 256);
  return Uint8Array.from(all);
}
/** A size takes as many bytes as it needs. Its first bits tell how many. */
function size(value: number): Uint8Array {
  let long = 1;
  while (value >= 2 ** (7 * long) - 1) long += 1;
  const all = new Uint8Array(long);
  let rest = value;
  for (let at = long - 1; at >= 0; at -= 1) {
    all[at] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  all[0] |= 1 << (8 - long);
  return all;
}
const element = (name: number, ...parts: Uint8Array[]) => {
  const body = together(parts);
  return together([id(name), size(body.length), body]);
};
const whole = (name: number, value: number) => element(name, value ? id(value) : Uint8Array.of(0));
const words = (name: number, value: string) => element(name, new TextEncoder().encode(value));
const real = (name: number, value: number) => {
  const data = new DataView(new ArrayBuffer(8));
  data.setFloat64(0, value);
  return element(name, new Uint8Array(data.buffer));
};

export function writeWebm(packets: readonly Packet[], { width, height, fps, colours }: FilmFormat): Blob {
  const head = element(0x1a45dfa3, whole(0x4286, 1), whole(0x42f7, 1), whole(0x42f2, 4), whole(0x42f3, 8), words(0x4282, "webm"), whole(0x4287, 4), whole(0x4285, 2));
  const info = element(0x1549a966, whole(0x2ad7b1, 1_000_000), real(0x4489, (packets.length * 1000) / fps), words(0x4d80, "RouteReel"), words(0x5741, "RouteReel"));
  const colour = colours ? [element(0x55b0, whole(0x55b1, colours.matrix), whole(0x55ba, colours.transfer), whole(0x55bb, colours.primaries), whole(0x55b9, colours.full ? 2 : 1))] : [];
  const tracks = element(0x1654ae6b, element(0xae, whole(0xd7, 1), whole(0x73c5, 1), whole(0x83, 1), whole(0x9c, 0), whole(0x23e383, Math.round(1e9 / fps)), words(0x86, "V_VP9"), element(0xe0, whole(0xb0, width), whole(0xba, height), ...colour)));

  // A new cluster with every key picture: a player can begin at any of them.
  const clusters: { time: number; body: Uint8Array<ArrayBuffer> }[] = [];
  let open: Uint8Array[] = [];
  let start = 0;
  const close = () => {
    if (open.length) clusters.push({ time: start, body: element(0x1f43b675, whole(0xe7, start), ...open) });
    open = [];
  };
  for (const packet of packets) {
    const time = Math.round(packet.time / 1000);
    if (packet.key || time - start > 30_000) {
      close();
      start = time;
    }
    const since = time - start;
    open.push(element(0xa3, Uint8Array.of(0x81, since >> 8, since, packet.key ? 0x80 : 0), packet.data));
  }
  close();

  // The index is written before the pictures. Its own length decides where they lie, so it is worked out twice.
  const cues = (first: number) => {
    let at = first;
    return element(
      0x1c53bb6b,
      ...clusters.map(({ time, body }) => {
        const point = element(0xbb, whole(0xb3, time), element(0xb7, whole(0xf7, 1), whole(0xf1, at)));
        at += body.length;
        return point;
      }),
    );
  };
  let index = cues(0);
  for (let round = 0; round < 4; round += 1) {
    const next = cues(info.length + tracks.length + index.length);
    const settled = next.length === index.length;
    index = next;
    if (settled) break;
  }
  const length = info.length + tracks.length + index.length + clusters.reduce((sum, { body }) => sum + body.length, 0);
  return new Blob([head, id(0x18538067), size(length), info, tracks, index, ...clusters.map(({ body }) => body)] as BlobPart[], { type: "video/webm" });
}
