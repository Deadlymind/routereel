// Opens GPX, TCX, KML, GeoJSON and FIT files, also when they are zipped with gzip.
import { isFit, readFit } from "./fit";
import { ToolError } from "./numbers";
import { type Stop, type StopKind, type Track, TrackBuilder, type TrackFile } from "./track";
import { walkXml } from "./xml";

export const largestFile = 25 * 1024 * 1024;

const number = (text: string | undefined): number => (text !== undefined && /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i.test(text) ? Number(text) : Number.NaN);
const seconds = (text: string): number => Date.parse(text.trim()) / 1000;

/** What a device calls the symbol of a place, sorted into the few that the map can draw. */
function kindOf(symbol: string): StopKind {
  if (/summit|peak|gipfel|sommet/i.test(symbol)) return "summit";
  if (/lodge|\bhut\b|h[üu]tte|refuge|shelter|cabin|building|restaurant|food/i.test(symbol)) return "hut";
  if (/water|lake|river|\bsee\b|\blac\b|swim/i.test(symbol)) return "water";
  return "place";
}

export function* readXml(text: string): Generator<number, TrackFile> {
  const tracks: Track[] = [];
  const stops: Stop[] = [];
  const path: string[] = [];
  let track: TrackBuilder | null = null;
  let stop: { lat: number; lon: number; name: string; symbol: string } | null = null;
  let placemark = "";
  let words = "";
  let point = { lat: Number.NaN, lon: Number.NaN, ele: Number.NaN, time: Number.NaN, heart: Number.NaN };
  let whens: number[] = [];
  let coords: string[] = [];
  const finish = () => {
    const built = track?.build();
    if (built) tracks.push(built);
    track = null;
  };
  const inside = (name: string) => path.includes(name);

  const listener = {
    open(name: string, attribute: (name: string) => string | undefined) {
      path.push(name);
      words = "";
      if (name === "trk" || name === "rte" || name === "Activity" || name === "Course") {
        finish();
        track = new TrackBuilder(name === "Activity" ? "" : undefined);
      } else if (name === "trkseg" || (name === "Track" && inside("TrainingCenterDatabase"))) {
        track ??= new TrackBuilder();
        track.pause();
      } else if (name === "trkpt" || name === "rtept") {
        track ??= new TrackBuilder();
        track.add(number(attribute("lat")), number(attribute("lon")));
      } else if (name === "wpt") stop = { lat: number(attribute("lat")), lon: number(attribute("lon")), name: "", symbol: "" };
      else if (name === "Trackpoint") point = { lat: Number.NaN, lon: Number.NaN, ele: Number.NaN, time: Number.NaN, heart: Number.NaN };
      else if (name === "Placemark") placemark = "";
      else if (name === "Track") {
        whens = [];
        coords = [];
      }
    },
    text(value: string) {
      words += value;
    },
    close(name: string) {
      path.pop();
      const parent = path[path.length - 1];
      const said = words.trim();
      words = "";
      if (parent === "trkpt") {
        if (name === "ele" && said) track?.amend("ele", number(said));
        else if (name === "time") track?.amend("time", seconds(said));
      } else if (name === "hr" && inside("trkpt")) track?.amend("heart", number(said));
      else if (parent === "rtept" && name === "ele" && said) track?.amend("ele", number(said));
      else if (stop && parent === "wpt") {
        if (name === "name") stop.name = said;
        else if (name === "sym" || name === "type") stop.symbol += ` ${said}`;
      } else if (name === "name" && (parent === "trk" || parent === "rte") && track) track.name = said;
      else if (name === "name" && parent === "Placemark") placemark = said;
      else if (name === "Name" && parent === "Course" && track) track.name = said;

      if (name === "wpt" && stop) {
        if (stop.name && Number.isFinite(stop.lat) && Number.isFinite(stop.lon)) stops.push({ lat: stop.lat, lon: stop.lon, name: stop.name.slice(0, 60), kind: kindOf(stop.symbol) });
        stop = null;
      } else if (name === "trk" || name === "rte" || name === "Activity" || name === "Course") finish();
      // TCX
      else if (name === "LatitudeDegrees" && inside("Trackpoint")) point.lat = number(said);
      else if (name === "LongitudeDegrees" && inside("Trackpoint")) point.lon = number(said);
      else if (name === "AltitudeMeters" && parent === "Trackpoint") point.ele = number(said);
      else if (name === "Time" && parent === "Trackpoint") point.time = seconds(said);
      else if (name === "Value" && parent === "HeartRateBpm" && inside("Trackpoint")) point.heart = number(said);
      else if (name === "Trackpoint") {
        // Indoors and during pauses there is a time but no place.
        if (!Number.isNaN(point.lat) && !Number.isNaN(point.lon)) track?.add(point.lat, point.lon, point.ele, point.time, point.heart);
      }
      // KML: a line, a point, or a recording with a time for every place.
      else if (name === "coordinates" && parent === "LineString") {
        const line = new TrackBuilder(placemark);
        for (const entry of said.split(/\s+/)) {
          if (!entry) continue;
          const [lon, lat, ele] = entry.split(",");
          line.add(number(lat), number(lon), ele?.trim() ? number(ele) : Number.NaN);
        }
        const built = line.build();
        if (built) tracks.push(built);
      } else if (name === "coordinates" && parent === "Point" && placemark) {
        const [lon, lat] = said.split(",");
        if (Number.isFinite(number(lat)) && Number.isFinite(number(lon))) stops.push({ lat: number(lat), lon: number(lon), name: placemark.slice(0, 60), kind: "place" });
      } else if (name === "when" && parent === "Track") whens.push(seconds(said));
      else if (name === "coord" && parent === "Track") coords.push(said);
      else if (name === "Track" && coords.length && !inside("TrainingCenterDatabase")) {
        const line = new TrackBuilder(placemark);
        coords.forEach((entry, index) => {
          const [lon, lat, ele] = entry.split(/\s+/);
          if (lat !== undefined) line.add(number(lat), number(lon), ele ? number(ele) : Number.NaN, whens[index] ?? Number.NaN);
        });
        const built = line.build();
        if (built) tracks.push(built);
      }
    },
  };
  yield* walkXml(text, listener);
  // Reached only with a file that breaks off in the middle.
  finish();
  return { tracks, stops };
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

export function readGeoJson(text: string): TrackFile {
  const damaged = () => new ToolError("Invalid GeoJSON. Check your file and try again.");
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    throw damaged();
  }
  const tracks: Track[] = [];
  const stops: Stop[] = [];
  const position = (value: unknown): [number, number, number | undefined] => {
    if (!Array.isArray(value) || value.length < 2 || !value.every((one) => typeof one === "number" && Number.isFinite(one))) throw new ToolError("This track contains invalid coordinates.");
    return [value[0], value[1], value[2]];
  };
  const read = (value: unknown, properties: Json, depth: number): void => {
    if (depth > 32) throw damaged();
    if (!isObject(value)) return;
    const label = typeof properties.name === "string" ? properties.name : typeof properties.title === "string" ? properties.title : "";
    const lines = (all: readonly unknown[], times: unknown) => {
      const track = new TrackBuilder(label);
      all.forEach((line, piece) => {
        if (!Array.isArray(line) || line.length > 250_000) throw new ToolError("Choose a track with 2 to 250,000 points.");
        const stamps = Array.isArray(times) ? (all.length === 1 && !Array.isArray(times[0]) ? times : times[piece]) : undefined;
        track.pause();
        line.forEach((entry: unknown, index: number) => {
          const [lon, lat, ele] = position(entry);
          const stamp: unknown = Array.isArray(stamps) ? stamps[index] : undefined;
          track.add(lat, lon, ele, typeof stamp === "string" ? seconds(stamp) : Number.NaN);
        });
      });
      const built = track.build();
      if (built) tracks.push(built);
    };
    if (value.type === "FeatureCollection" && Array.isArray(value.features)) for (const feature of value.features) read(feature, {}, depth + 1);
    else if (value.type === "Feature") read(value.geometry, isObject(value.properties) ? value.properties : {}, depth + 1);
    else if (value.type === "GeometryCollection" && Array.isArray(value.geometries)) for (const geometry of value.geometries) read(geometry, properties, depth + 1);
    else if (value.type === "MultiLineString" && Array.isArray(value.coordinates)) lines(value.coordinates, properties.coordTimes);
    else if (value.type === "LineString") lines([value.coordinates], properties.coordTimes);
    else if (value.type === "Point" && label) {
      const [lon, lat] = position(value.coordinates);
      stops.push({ lat, lon, name: label.slice(0, 60), kind: kindOf(typeof properties.natural === "string" ? properties.natural : "") });
    }
  };
  read(root, {}, 0);
  return { tracks, stops };
}

/** The file as text or bytes, unpacked if it is a .gz. */
async function unpack(file: Blob): Promise<Uint8Array> {
  const start = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (start[0] !== 0x1f || start[1] !== 0x8b) return new Uint8Array(await file.arrayBuffer());
  try {
    const open = file.stream().pipeThrough(new DecompressionStream("gzip"));
    const bytes = new Uint8Array(await new Response(open).arrayBuffer());
    if (bytes.length > largestFile * 4) throw new ToolError("Choose a route file no larger than 25 MB.");
    return bytes;
  } catch (problem) {
    if (problem instanceof ToolError) throw problem;
    throw new ToolError("This compressed file is damaged. Download it again, or unpack it first.");
  }
}

/** Lets the browser draw and answer clicks before the work goes on. */
export const breathe = (): Promise<void> => new Promise((done) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    channel.port1.close();
    done();
  };
  channel.port2.postMessage(0);
});

export async function readFile(file: Blob, onProgress?: (share: number) => void): Promise<TrackFile> {
  if (file.size > largestFile) throw new ToolError("Choose a route file no larger than 25 MB.");
  const bytes = await unpack(file);
  const read = async (): Promise<TrackFile> => {
    if (isFit(bytes)) return readFit(bytes);
    const text = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : "utf-8").decode(bytes).trim();
    if (text.startsWith("{")) return readGeoJson(text);
    if (!text.startsWith("<")) throw new ToolError("Choose a GPX, TCX, KML, GeoJSON or FIT file with a route.");
    const work = readXml(text);
    let pause = performance.now() + 24;
    for (;;) {
      const step = work.next();
      if (step.done) return step.value;
      if (performance.now() < pause) continue;
      onProgress?.(step.value / text.length);
      await breathe();
      pause = performance.now() + 24;
    }
  };
  const found = await read();
  if (!found.tracks.length) throw new ToolError("No route was found in this file. It needs a recorded track, a planned route or a line.");
  return found;
}
