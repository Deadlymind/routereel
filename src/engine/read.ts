// Opens GPX, TCX, KML, GeoJSON and FIT files, also when they are packed as .gz, .zip or .kmz.
import { isFit, readFit } from "./fit";
import { ToolError } from "./numbers";
import { moves, type Stop, type StopKind, type Track, TrackBuilder, type TrackFile } from "./track";
import { walkXml } from "./xml";
import { inflate, isZip, unzip } from "./zip";

export const largestFile = 25 * 1024 * 1024;

const number = (text: string | undefined): number => (text !== undefined && /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i.test(text) ? Number(text) : Number.NaN);
/** A time without a zone is meant as world time. Read as the time of this computer it would change from one browser to the next. */
const seconds = (text: string): number => {
  const said = text.trim().replace(/^(\d{4}-\d\d-\d\d)\s+(?=\d)/, "$1T");
  return Date.parse(/T\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/.test(said) ? `${said}Z` : said) / 1000;
};

/** The height of a named place. Many programs write a nought when they do not know it. */
const heightOf = (value: number | undefined): Pick<Stop, "ele"> => (value && Number.isFinite(value) ? { ele: value } : {});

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
  let stop: { lat: number; lon: number; ele: number; name: string; symbol: string } | null = null;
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
      } else if (name === "wpt") stop = { lat: number(attribute("lat")), lon: number(attribute("lon")), ele: Number.NaN, name: "", symbol: "" };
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
        else if (name === "ele") stop.ele = number(said);
        else if (name === "sym" || name === "type") stop.symbol += ` ${said}`;
      } else if (name === "name" && (parent === "trk" || parent === "rte") && track) track.name = said;
      else if (name === "name" && parent === "Placemark") placemark = said;
      else if (name === "Name" && parent === "Course" && track) track.name = said;

      if (name === "wpt" && stop) {
        if (stop.name && Number.isFinite(stop.lat) && Number.isFinite(stop.lon)) stops.push({ lat: stop.lat, lon: stop.lon, name: stop.name.slice(0, 60), kind: kindOf(stop.symbol), ...heightOf(stop.ele) });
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
        const [lon, lat, ele] = said.split(",");
        if (Number.isFinite(number(lat)) && Number.isFinite(number(lon))) stops.push({ lat: number(lat), lon: number(lon), name: placemark.slice(0, 60), kind: "place", ...heightOf(number(ele)) });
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
  /** Longitude, latitude and height, or null when this is no position. */
  const position = (value: unknown): [number, number, number | undefined] | null => (Array.isArray(value) && value.length >= 2 && value.every((one) => typeof one === "number" && Number.isFinite(one)) ? [value[0], value[1], value[2]] : null);
  const read = (value: unknown, properties: Json, depth: number): void => {
    if (depth > 32) throw damaged();
    if (!isObject(value)) return;
    const label = typeof properties.name === "string" ? properties.name : typeof properties.title === "string" ? properties.title : "";
    // What a program knows about every point stands beside the line, and two names for it are in use.
    const beside: Json = isObject(properties.coordinateProperties) ? properties.coordinateProperties : {};
    const lines = (all: readonly unknown[]) => {
      const track = new TrackBuilder(label);
      const listed = (values: unknown, piece: number): readonly unknown[] => {
        const own: unknown = Array.isArray(values) ? (all.length === 1 && !Array.isArray(values[0]) ? values : values[piece]) : null;
        return Array.isArray(own) ? own : [];
      };
      all.forEach((line, piece) => {
        if (!Array.isArray(line) || line.length > 250_000) throw new ToolError("Choose a track with 2 to 250,000 points.");
        const stamps = listed(beside.times ?? properties.coordTimes, piece);
        const beats = listed(beside.heart ?? beside.heartRates ?? properties.heartRates, piece);
        track.pause();
        line.forEach((entry: unknown, index: number) => {
          const [lon, lat, ele] = position(entry) ?? [Number.NaN, Number.NaN, undefined];
          const stamp = stamps[index];
          const beat = beats[index];
          track.add(lat, lon, ele, typeof stamp === "string" ? seconds(stamp) : Number.NaN, typeof beat === "number" ? beat : Number.NaN);
        });
      });
      const built = track.build();
      if (built) tracks.push(built);
    };
    if (value.type === "FeatureCollection" && Array.isArray(value.features)) for (const feature of value.features) read(feature, {}, depth + 1);
    else if (value.type === "Feature") read(value.geometry, isObject(value.properties) ? value.properties : {}, depth + 1);
    else if (value.type === "GeometryCollection" && Array.isArray(value.geometries)) for (const geometry of value.geometries) read(geometry, properties, depth + 1);
    else if (value.type === "MultiLineString" && Array.isArray(value.coordinates)) lines(value.coordinates);
    else if (value.type === "LineString") lines([value.coordinates]);
    else if (value.type === "Point" && label) {
      const place = position(value.coordinates);
      if (place) stops.push({ lat: place[1], lon: place[0], name: label.slice(0, 60), kind: kindOf(typeof properties.natural === "string" ? properties.natural : ""), ...heightOf(place[2]) });
    }
  };
  read(root, {}, 0);
  return { tracks, stops };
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

/** A hundred megabytes of text are far more than 250,000 points take. */
const mostUnpacked = largestFile * 4;
const isGzip = (bytes: Uint8Array) => bytes[0] === 0x1f && bytes[1] === 0x8b;

/** How the letters of a file are written: a mark at its beginning says so, or the first line of an XML file, and otherwise it is UTF-8. */
function lettersOf(bytes: Uint8Array): string {
  const [first, second] = bytes;
  if ((first === 0xff && second === 0xfe) || (first === 0x3c && second === 0)) return "utf-16le";
  if ((first === 0xfe && second === 0xff) || (first === 0 && second === 0x3c)) return "utf-16be";
  const said = /^\s*<\?xml\s[^>]*?encoding\s*=\s*["']([\w.:-]+)["']/i.exec(new TextDecoder("latin1").decode(bytes.subarray(0, 200)))?.[1];
  // If this could be read at all, two bytes for every letter it is not, whatever the line claims.
  return said && !/utf-?16|ucs-?2/i.test(said) ? said : "utf-8";
}

function textOf(bytes: Uint8Array): string {
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(lettersOf(bytes));
  } catch {
    // A name no browser knows.
    decoder = new TextDecoder();
  }
  return decoder.decode(bytes).trim();
}

async function readBytes(bytes: Uint8Array, onProgress?: (share: number) => void): Promise<TrackFile> {
  if (isFit(bytes)) return readFit(bytes);
  const text = textOf(bytes);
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
}

/** Every route in the archive. One damaged file among them does not spoil the others. */
async function readArchive(bytes: Uint8Array<ArrayBuffer>, onProgress?: (share: number) => void): Promise<TrackFile> {
  const files: { name: string; found: TrackFile }[] = [];
  let first: unknown = null;
  // Some sites pack every recording once more before they pack them all together.
  for await (const { name, bytes: inside, share } of unzip(bytes, /\.(gpx|tcx|fit|kml|geojson|json)(\.gz)?$/i, mostUnpacked)) {
    onProgress?.(share);
    try {
      const open = isGzip(inside) ? await inflate(new Blob([inside]), "gzip", mostUnpacked) : inside;
      files.push({ name: name.replace(/\.gz$/i, "").replace(/\.\w+$/, ""), found: await readBytes(open) });
    } catch (problem) {
      first ??= problem;
    }
    await breathe();
  }
  if (!files.length && first) throw first;
  return {
    tracks: files.flatMap(({ name, found }) => found.tracks.map((track) => (files.length > 1 && !track.name ? { ...track, name } : track))),
    stops: files.flatMap(({ found }) => found.stops),
  };
}

export async function readFile(file: Blob, onProgress?: (share: number) => void): Promise<TrackFile> {
  if (file.size > largestFile) throw new ToolError("Choose a route file no larger than 25 MB.");
  if (!file.size) throw new ToolError("This file is empty.");
  let bytes = new Uint8Array(await file.arrayBuffer());
  if (isGzip(bytes)) {
    try {
      bytes = await inflate(file, "gzip", mostUnpacked);
    } catch (problem) {
      if (problem instanceof ToolError) throw problem;
      throw new ToolError("This archive is damaged. Download it again, or unpack it first.");
    }
  }
  const found = await (isZip(bytes) ? readArchive(bytes, onProgress) : readBytes(bytes, onProgress));
  if (!found.tracks.length) throw new ToolError("No route was found in this file. It needs a recorded track, a planned route or a line.");
  const tracks = found.tracks.filter(moves);
  if (!tracks.length) throw new ToolError("This route has no measurable distance.");
  return { ...found, tracks };
}
