// Reads saved films from their bytes alone, knowing nothing of the code that wrote them, and has the browser draw what is in them.
import type { Page } from "@playwright/test";

export type Film = {
  readonly kind: "mp4" | "webm";
  readonly codec: string;
  /** What a decoder has to know before the first picture. */
  readonly setup: readonly number[] | null;
  readonly width: number;
  readonly height: number;
  /** Seconds, as the head of the file says. */
  readonly length: number;
  /** Every picture in the order in which it is stored: where it lies, how long it is, at which second it is shown, and whether it stands for itself. */
  readonly pictures: readonly { readonly at: number; readonly size: number; readonly time: number; readonly key: boolean }[];
  /** Dates that the file gives away. */
  readonly dates: readonly number[];
};
type Span = { readonly at: number; readonly end: number };

/** The boxes of an MP4 between two places, each with where its content lies. */
function boxes(file: Buffer, { at: from, end }: Span): Map<string, Span> {
  const found = new Map<string, Span>();
  for (let at = from; at < end; ) {
    const size = file.readUInt32BE(at);
    if (size < 8 || at + size > end) throw new Error(`The box at ${at} does not fit into the film`);
    found.set(file.toString("latin1", at + 4, at + 8), { at: at + 8, end: at + size });
    at += size;
  }
  return found;
}

function readMp4(file: Buffer): Film {
  const inside = (path: string): Span =>
    path.split("/").reduce<Span>(
      (span, name) => {
        const next = boxes(file, span).get(name);
        if (!next) throw new Error(`The film has no ${path}`);
        return next;
      },
      { at: 0, end: file.length },
    );
  const u32 = (at: number) => file.readUInt32BE(at);
  const track = "moov/trak/mdia";
  const tables = boxes(file, inside(`${track}/minf/stbl`));
  const table = (name: string) => {
    const { at } = tables.get(name) ?? { at: -1 };
    return at < 0 ? { at, rows: 0 } : { at: at + 8, rows: u32(at + 4) };
  };
  /** Rows of "so many times this value". */
  const runs = ({ at, rows }: { at: number; rows: number }): number[] => Array.from({ length: rows }, (_, row) => new Array<number>(u32(at + row * 8)).fill(u32(at + row * 8 + 4))).flat();

  const [movie, media] = [inside("moov/mvhd").at, inside(`${track}/mdhd`).at];
  const clock = u32(media + 12);
  const sizes = inside(`${track}/minf/stbl/stsz`).at;
  const [chunks, share, keys, late] = [table("stco"), table("stsc"), table("stss"), runs(table("ctts"))];
  const count = u32(sizes + 8);
  if (chunks.rows !== 1 || share.rows !== 1 || u32(share.at + 4) !== count) throw new Error("The pictures do not lie in one piece");
  const whole = new Set(Array.from({ length: keys.rows }, (_, row) => u32(keys.at + row * 4) - 1));
  // From which moment of the pictures on the film plays.
  const begin = u32(inside("moov/trak/edts/elst").at + 12);
  let at = u32(chunks.at);
  let time = 0;
  const pictures = runs(table("stts")).map((step, index) => {
    const one = { at, size: u32(sizes + 12 + index * 4), time: (time + (late[index] ?? 0) - begin) / clock, key: whole.has(index) };
    at += one.size;
    time += step;
    return one;
  });
  if (pictures.length !== count || at !== file.length) throw new Error(`${pictures.length} pictures of ${count} end at ${at}, and the file at ${file.length}`);

  const sample = table("stsd").at;
  const setup = boxes(file, { at: sample + 86, end: sample + u32(sample) }).get("avcC");
  if (file.toString("latin1", sample + 4, sample + 8) !== "avc1" || !setup) throw new Error("The film is not H.264");
  const description = [...file.subarray(setup.at, setup.end)];
  return {
    kind: "mp4",
    codec: `avc1.${description.slice(1, 4).map((value) => value.toString(16).padStart(2, "0")).join("")}`,
    setup: description,
    width: file.readUInt16BE(sample + 32),
    height: file.readUInt16BE(sample + 34),
    length: u32(movie + 16) / u32(movie + 12),
    pictures,
    dates: [movie, media, inside("moov/trak/tkhd").at].flatMap((head) => [u32(head + 4), u32(head + 8)]).filter(Boolean),
  };
}

type Element = Span & { readonly id: number };
/** The elements of a WebM between two places. */
function elements(file: Buffer, { at: from, end }: Span): Element[] {
  const found: Element[] = [];
  for (let at = from; at < end; ) {
    const wide = Math.clz32(file[at]) - 23;
    const id = file.readUIntBE(at, wide);
    at += wide;
    const long = Math.clz32(file[at]) - 23;
    let size = file[at] & (255 >> long);
    for (let one = 1; one < long; one += 1) size = size * 256 + file[at + one];
    at += long;
    if (at + size > end) throw new Error(`The element ${id.toString(16)} does not fit into the film`);
    found.push({ id, at, end: at + size });
    at += size;
  }
  return found;
}

function readWebm(file: Buffer): Film {
  const inside = (span: Span, ...ids: number[]): Span =>
    ids.reduce<Span>((outer, id) => {
      const next = elements(file, outer).find((one) => one.id === id);
      if (!next) throw new Error(`The film has no ${id.toString(16)}`);
      return next;
    }, span);
  const whole = ({ at, end }: Span) => file.readUIntBE(at, end - at);
  const film = inside({ at: 0, end: file.length }, 0x18538067);
  const facts = inside(film, 0x1549a966);
  const track = inside(film, 0x1654ae6b, 0xae);
  const tick = whole(inside(facts, 0x2ad7b1)) / 1e9;
  const pictures = elements(file, film)
    .filter(({ id }) => id === 0x1f43b675)
    .flatMap((cluster) => {
      const start = whole(inside(cluster, 0xe7));
      return elements(file, cluster)
        .filter(({ id }) => id === 0xa3)
        .map(({ at, end }) => ({ at: at + 4, size: end - at - 4, time: (start + file.readInt16BE(at + 1)) * tick, key: (file[at + 3] & 0x80) !== 0 }));
    });
  const name = inside(track, 0x86);
  if (file.toString("latin1", name.at, name.end) !== "V_VP9") throw new Error("The film is not VP9");
  return {
    kind: "webm",
    codec: "vp09.00.51.08",
    setup: null,
    width: whole(inside(track, 0xe0, 0xb0)),
    height: whole(inside(track, 0xe0, 0xba)),
    length: file.readDoubleBE(inside(facts, 0x4489).at) * tick,
    pictures,
    dates: elements(file, facts).filter(({ id }) => id === 0x4461).map(whole),
  };
}

export const readFilm = (file: Buffer): Film => (file.toString("latin1", 4, 8) === "ftyp" ? readMp4(file) : readWebm(file));

let laid = 0;
/** Lays a saved file into the page and returns its address there. A hundred megabytes are too much for one answer, so it comes in parts. */
export async function lay(page: Page, file: Buffer): Promise<string> {
  const part = 8_000_000;
  laid += 1;
  const place = `/laid-by-the-test-${laid}`;
  await page.route(`**${place}/*`, (route) => {
    const from = Number(new URL(route.request().url()).pathname.split("/").at(-1)) * part;
    return route.fulfill({ body: file.subarray(from, from + part), contentType: "application/octet-stream" });
  });
  return page.evaluate(
    async ({ place, parts }) => {
      const all: Blob[] = [];
      for (let at = 0; at < parts; at += 1) all.push(await (await fetch(`${place}/${at}`)).blob());
      return URL.createObjectURL(new Blob(all));
    },
    { place, parts: Math.ceil(file.length / part) },
  );
}

/** From now on, notes everything that an encoder in this page is told and given. Of a picture it keeps a number that changes with every pixel. */
export const noteFrames = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const given: Promise<string>[] = [];
    Object.assign(window, { given });
    const { configure, encode } = VideoEncoder.prototype;
    VideoEncoder.prototype.configure = function (this: VideoEncoder, config: VideoEncoderConfig) {
      given.push(Promise.resolve(JSON.stringify(config)));
      configure.call(this, config);
    };
    VideoEncoder.prototype.encode = function (this: VideoEncoder, frame: VideoFrame, options?: VideoEncoderEncodeOptions) {
      const twin = frame.clone();
      const told = `${frame.timestamp} ${frame.duration} ${frame.codedWidth} × ${frame.codedHeight} ${JSON.stringify(options)}`;
      const look = async () => {
        const bytes = new Uint8Array(twin.allocationSize());
        await twin.copyTo(bytes);
        twin.close();
        let sum = 0;
        for (const four of new Uint32Array(bytes.buffer, 0, bytes.length >> 2)) sum = (Math.imul(sum, 31) + four) | 0;
        return `${told} ${sum}`;
      };
      given.push(look());
      encode.call(this, frame, options);
    };
  });
export const framesGiven = (page: Page): Promise<string[]> => page.evaluate(() => Promise.all((window as unknown as { given: Promise<string>[] }).given));

/**
 * Has the browser draw every picture of a saved film: how many come out, how large they are, and how many show something
 * else than the one before. "keep" leaves small copies of them in the page, and "compare" says how far their colours are from those.
 */
export async function drawAll(page: Page, file: Buffer, { codec, setup, width, height, pictures }: Film, role: "look" | "keep" | "compare" = "look") {
  const address = await lay(page, file);
  return page.evaluate(
    async ({ address, codec, setup, width, height, pictures, role }) => {
      const kept = ((window as unknown as { kept?: Uint8ClampedArray[] }).kept ??= []);
      const bytes = new Uint8Array(await (await fetch(address)).arrayBuffer());
      const small = new OffscreenCanvas(192, Math.round((192 * height) / width));
      const brush = small.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
      const sizes = new Set<string>();
      let drawn = 0;
      let moving = 0;
      let apart = 0;
      let most = 0;
      let before: Uint8ClampedArray | null = null;
      let problem: string | null = null;
      const decoder = new VideoDecoder({
        output(frame) {
          drawn += 1;
          sizes.add(`${frame.displayWidth} × ${frame.displayHeight}`);
          brush.drawImage(frame, 0, 0, small.width, small.height);
          frame.close();
          const { data } = brush.getImageData(0, 0, small.width, small.height);
          let change = 0;
          if (before) for (let at = 0; at < data.length; at += 1) change += Math.abs(data[at] - before[at]);
          if (change / data.length > 0.01) moving += 1;
          before = data;
          if (role === "keep") kept.push(data);
          if (role !== "compare") return;
          const twin = kept[drawn - 1];
          for (let at = 0; at < data.length; at += 1) {
            if (at % 4 === 3) continue;
            const off = twin ? Math.abs(data[at] - twin[at]) : 255;
            apart += off / (data.length * 0.75) / pictures.length;
            most = Math.max(most, off);
          }
        },
        error(why) {
          problem = why.message;
        },
      });
      decoder.configure({ codec, codedWidth: width, codedHeight: height, ...(setup ? { description: Uint8Array.from(setup) } : {}) });
      for (const { at, size, time, key } of pictures) {
        if (problem) break;
        decoder.decode(new EncodedVideoChunk({ type: key ? "key" : "delta", timestamp: Math.round(time * 1e6), data: bytes.subarray(at, at + size) }));
        while (decoder.decodeQueueSize > 8 && !problem) await new Promise((done) => setTimeout(done, 4));
      }
      if (!problem) await decoder.flush();
      return { problem, drawn, moving, sizes: [...sizes], apart, most };
    },
    { address, codec, setup, width, height, pictures, role },
  );
}

/** A saved picture on a grid of a few cells, as red, green and blue, to compare large sheets with small ones. */
export async function grid(page: Page, file: Buffer, columns: number, rows: number): Promise<number[]> {
  const address = await lay(page, file);
  return page.evaluate(
    async ({ address, columns, rows }) => {
      const blob = new Blob([await (await fetch(address)).arrayBuffer()], { type: "image/png" });
      const picture = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(columns * 4, rows * 4);
      const brush = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
      brush.imageSmoothingQuality = "high";
      brush.drawImage(picture, 0, 0, canvas.width, canvas.height);
      picture.close();
      const { data } = brush.getImageData(0, 0, canvas.width, canvas.height);
      const cells = new Array<number>(columns * rows * 3).fill(0);
      for (let y = 0; y < canvas.height; y += 1) for (let x = 0; x < canvas.width; x += 1) for (let channel = 0; channel < 3; channel += 1) cells[(Math.floor(y / 4) * columns + Math.floor(x / 4)) * 3 + channel] += data[(y * canvas.width + x) * 4 + channel] / 16;
      return cells;
    },
    { address, columns, rows },
  );
}
