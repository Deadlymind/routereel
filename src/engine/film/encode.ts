// Turns drawn frames into a video file, as fast as the device can and exactly
// frame by frame. It goes on in a tab that is not visible.
import { ToolError } from "../numbers";
import { breathe } from "../read";
import type { Colours, Packet } from "./mp4";

export type Container = "mp4" | "webm";
export type FilmSize = { readonly width: number; readonly height: number; readonly fps: number };
export type Film = FilmSize & {
  readonly container: Container;
  readonly seconds: number;
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  /** Draws the moment onto the canvas. */
  readonly draw: (seconds: number) => void;
  readonly onProgress: (share: number) => void;
  readonly signal: AbortSignal;
};

const primaries: ReadonlyMap<string, number> = new Map([["bt709", 1], ["bt470bg", 5], ["smpte170m", 6], ["bt2020", 9], ["smpte432", 12]]);
const transfers: ReadonlyMap<string, number> = new Map([["bt709", 1], ["smpte170m", 6], ["linear", 8], ["iec61966-2-1", 13], ["pq", 16], ["hlg", 18]]);
const matrices: ReadonlyMap<string, number> = new Map([["rgb", 0], ["bt709", 1], ["bt470bg", 5], ["smpte170m", 6], ["bt2020-ncl", 9]]);
/**
 * What the encoder made of the colours of the canvas. Every browser does it in
 * its own way, and a file that claims another one is shown too dark or too pale.
 */
export function coloursOf(space: VideoColorSpaceInit | undefined): Colours | null {
  if (typeof space?.fullRange !== "boolean") return null;
  // 2 stands for "not said".
  const code = (names: ReadonlyMap<string, number>, name: string | null | undefined) => names.get(name ?? "") ?? 2;
  return { primaries: code(primaries, space.primaries), transfer: code(transfers, space.transfer), matrix: code(matrices, space.matrix), full: space.fullRange };
}

/** Lines and flat colours need more bits than a filmed landscape. */
export const bitrateFor = ({ width, height, fps }: FilmSize): number => Math.round(Math.min(60_000_000, width * height * fps ** 0.75 * 0.45));

const twoSigns = (value: number) => value.toString(16).padStart(2, "0");
function candidates(container: Container, { width, height, fps }: FilmSize): VideoEncoderConfig[] {
  const rate = (width * height * fps) / 1e6;
  const base = { width, height, framerate: fps, bitrate: bitrateFor({ width, height, fps }), latencyMode: "quality" } satisfies Partial<VideoEncoderConfig>;
  if (container === "mp4") {
    const level = rate <= 32 ? 0x1f : rate <= 63 ? 0x28 : rate <= 125 ? 0x2a : rate <= 250 ? 0x33 : 0x34;
    return ["6400", "4d00", "42e0"].map((profile) => ({ ...base, codec: `avc1.${profile}${twoSigns(level)}`, avc: { format: "avc" } }));
  }
  const level = rate <= 36 ? 31 : rate <= 73 ? 40 : rate <= 147 ? 41 : rate <= 295 ? 50 : 51;
  return [{ ...base, codec: `vp09.00.${level}.08` }];
}

async function configFor(container: Container, size: FilmSize): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  for (const config of candidates(container, size)) {
    try {
      const { supported } = await VideoEncoder.isConfigSupported(config);
      if (supported) return config;
    } catch {
      // This browser does not know the codec at all.
    }
  }
  return null;
}

/** Which files this browser can write frame by frame. */
export async function containersFor(size: FilmSize): Promise<Container[]> {
  const able = await Promise.all((["mp4", "webm"] as const).map(async (container) => ((await configFor(container, size)) ? container : null)));
  return able.filter((container) => container !== null);
}

/** Until the encoder has taken the next picture. A timer alone would be slowed down to once a second in a hidden tab. */
const relief = (encoder: VideoEncoder): Promise<void> =>
  new Promise((done) => {
    const go = () => {
      clearTimeout(timer);
      encoder.removeEventListener("dequeue", go);
      done();
    };
    const timer = setTimeout(go, 50);
    encoder.addEventListener("dequeue", go);
  });

export async function encodeFilm(film: Film): Promise<Blob> {
  const { width, height, fps, container, seconds, canvas, draw, onProgress, signal } = film;
  const config = await configFor(container, film);
  if (!config) throw new ToolError("This browser cannot write this format in this size. Choose a smaller size or the other format.");
  const packets: Packet[] = [];
  let description: Uint8Array | null = null;
  let colours: Colours | null = null;
  let failure: unknown = null;
  const encoder = new VideoEncoder({
    output(chunk, metadata) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({ data, time: chunk.timestamp, key: chunk.type === "key" });
      colours ??= coloursOf(metadata?.decoderConfig?.colorSpace);
      const given = metadata?.decoderConfig?.description;
      if (given && !description) description = given instanceof ArrayBuffer ? new Uint8Array(given.slice(0)) : new Uint8Array(ArrayBuffer.isView(given) ? given.buffer.slice(given.byteOffset, given.byteOffset + given.byteLength) : given);
    },
    error(problem) {
      failure = problem;
    },
  });
  try {
    encoder.configure(config);
    const count = Math.max(1, Math.round(seconds * fps));
    for (let index = 0; index < count; index += 1) {
      signal.throwIfAborted();
      if (failure) throw failure;
      draw(index / fps);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((index * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: index % (fps * 2) === 0 });
      frame.close();
      onProgress((index + 1) / count);
      await breathe();
      // The encoder works beside this loop. Do not run away from it.
      while (encoder.encodeQueueSize > 6 && !failure) {
        signal.throwIfAborted();
        await relief(encoder);
      }
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  if (!packets.length) throw new ToolError("The browser made an empty video. Choose a smaller size or the other format.");
  if (container === "mp4") return (await import("./mp4")).writeMp4(packets, { width, height, fps, description, colours });
  return (await import("./webm")).writeWebm(packets, { width, height, fps, description, colours });
}

/** What browsers without an encoder of their own can record, in the order of preference. */
export const recordable = (): string | null => {
  if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement === "undefined" || !("captureStream" in HTMLCanvasElement.prototype)) return null;
  return ["video/mp4;codecs=avc1.640028", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
};

const unseen = () => new ToolError("Recording stopped because the tab was hidden. Keep it visible until the video is saved.");

/** The way for older browsers: play the film once and record it while it runs. */
export async function recordFilm({ width, height, fps, seconds, draw, onProgress, signal }: Omit<Film, "canvas" | "container">, canvas: HTMLCanvasElement): Promise<Blob> {
  const type = recordable();
  if (!type) throw new ToolError("This browser cannot write videos. Try a recent version of Chrome, Edge, Firefox or Safari, or save the poster instead.");
  // Nothing moves in a hidden tab, and the film would show its first picture all the time.
  if (document.hidden) throw unseen();
  draw(0);
  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrateFor({ width, height, fps }) });
  const parts: Blob[] = [];
  recorder.ondataavailable = ({ data }) => {
    if (data.size) parts.push(data);
  };
  try {
    await new Promise<void>((done, failed) => {
      let frame = 0;
      const stop = (problem?: unknown) => {
        cancelAnimationFrame(frame);
        document.removeEventListener("visibilitychange", away);
        if (recorder.state !== "inactive") recorder.stop();
        if (problem) failed(problem);
      };
      const away = () => {
        if (document.hidden) stop(unseen());
      };
      document.addEventListener("visibilitychange", away);
      recorder.onerror = () => stop(new ToolError("Recording failed. Choose a smaller size or try another browser."));
      recorder.onstop = () => done();
      const begin = performance.now();
      const step = () => {
        if (signal.aborted) {
          stop(signal.reason);
          return;
        }
        const now = (performance.now() - begin) / 1000;
        try {
          draw(Math.min(now, seconds));
        } catch (problem) {
          stop(problem);
          return;
        }
        onProgress(Math.min(1, now / seconds));
        if (now >= seconds + 0.12) stop();
        else frame = requestAnimationFrame(step);
      };
      recorder.start(500);
      frame = requestAnimationFrame(step);
    });
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
  const film = new Blob(parts, { type: type.split(";")[0] });
  if (!film.size) throw new ToolError("The browser made an empty video. Choose a smaller size or try another browser.");
  return film;
}
