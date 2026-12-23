import { describe, expect, it } from "vitest";
import { distance, middleOf, projection } from "./geo";
import { largestFile, readFile, readGeoJson } from "./read";
import { prepare } from "./route";
import { choices, chosen, firstChoice, type Track, type TrackFile } from "./track";

const open = (text: string, name = "a.gpx") => readFile(new File([text], name));
const only = (file: TrackFile): Track => chosen(file, firstChoice(file));
const measure = (track: Track, reverse = false) => {
  const { route } = prepare(track, projection(middleOf([track])), { reverse });
  if (!route) throw new Error("No route");
  return route;
};
const gpx = (inside: string) => `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">${inside}</gpx>`;
const point = (lat: number, lon: number, more = "") => `<trkpt lat="${lat}" lon="${lon}">${more}</trkpt>`;

describe("GPX", () => {
  it("reads heights, times, heart rate and the name", async () => {
    const file = await open(
      gpx(
        `<trk><name>Up &amp; over</name><trkseg>${[0, 1, 2].map((step) => point(47, 8 + step / 100, `<ele>${500 + step * 40}</ele><time>2026-05-01T08:0${step}:00Z</time><extensions><gpxtpx:TrackPointExtension xmlns:gpxtpx="x"><gpxtpx:hr>${120 + step}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>`)).join("")}</trkseg></trk>`,
      ),
    );
    const track = only(file);
    expect(track.name).toBe("Up & over");
    expect([...(track.ele ?? [])]).toEqual([500, 540, 580]);
    expect([...(track.heart ?? [])]).toEqual([120, 121, 122]);
    expect((track.time?.[2] ?? 0) - (track.time?.[0] ?? 0)).toBe(120);
  });

  it("keeps every piece of a recording that was paused", async () => {
    // The old reader animated the piece with the most points and dropped the rest.
    const file = await open(gpx(`<trk><trkseg>${point(47, 8)}${point(47, 8.01)}</trkseg><trkseg>${point(47, 8.0101)}${point(47, 8.02)}${point(47, 8.03)}</trkseg></trk>`));
    expect(only(file).lat).toHaveLength(5);
    expect(only(file).pieces).toEqual([0, 2]);
    expect(choices(file)).toHaveLength(3);
  });

  it("drops pieces in which nobody moved, but keeps the rest of the file", async () => {
    const still = Array.from({ length: 30 }, () => point(47, 8)).join("");
    const file = await open(gpx(`<trk><trkseg>${still}</trkseg><trkseg>${point(47, 8)}${point(47, 8.01)}</trkseg></trk>`));
    expect(only(file).lat).toHaveLength(2);
  });

  it("reads planned routes and named places", async () => {
    const file = await open(gpx(`<wpt lat="47" lon="8"><name>Hut</name><sym>Lodge</sym></wpt><rte><rtept lat="47" lon="8"/><rtept lat="47.1" lon="8"/></rte>`));
    expect(only(file).lat).toHaveLength(2);
    expect(file.stops).toEqual([{ lat: 47, lon: 8, name: "Hut", kind: "hut" }]);
  });

  it("keeps the height of a named place, unless it is a nought", async () => {
    const place = (name: string, ele: string) => `<wpt lat="47" lon="8">${ele}<name>${name}</name><sym>Summit</sym></wpt>`;
    const { stops } = await open(gpx(`${place("High", "<ele>2501.9</ele>")}${place("Unknown", "<ele>0</ele>")}${place("Silent", "")}<rte><rtept lat="47" lon="8"/><rtept lat="47.1" lon="8"/></rte>`));
    expect(stops.map(({ name, kind, ele }) => [name, kind, ele])).toEqual([
      ["High", "summit", 2501.9],
      ["Unknown", "summit", undefined],
      ["Silent", "summit", undefined],
    ]);
    expect(readGeoJson('{"type":"FeatureCollection","features":[{"type":"Feature","properties":{"name":"Top","natural":"peak"},"geometry":{"type":"Point","coordinates":[8,47,2100]}}]}').stops[0].ele).toBe(2100);
  });

  it("refuses positions that do not exist, and files that hide something", async () => {
    await expect(open(gpx(`<trk><trkseg>${point(92, 0)}${point(90, 3)}</trkseg></trk>`))).rejects.toThrow("invalid coordinates");
    await expect(open(gpx(`<trk><trkseg><trkpt lat="abc" lon="3"/><trkpt lat="1" lon="3"/></trkseg></trk>`))).rejects.toThrow("invalid coordinates");
    await expect(open(`<!DOCTYPE gpx [<!ENTITY a "b">]><gpx><trk><trkseg>${point(1, 1)}${point(2, 2)}</trkseg></trk></gpx>`)).rejects.toThrow();
    await expect(open(gpx(""))).rejects.toThrow("No route was found");
    await expect(open(gpx(`<trk><trkseg>${point(0, 7)}${point(0, 7)}</trkseg></trk>`))).rejects.toThrow("no measurable distance");
    await expect(open("hello", "a.txt")).rejects.toThrow("Choose a GPX");
  });

  it("leaves out a damaged point and keeps the hundred others", async () => {
    const points = Array.from({ length: 100 }, (_, at) => point(47 + at / 1000, 8));
    for (const broken of [point(Number.NaN, 8), '<trkpt lat="" lon="8"/>', point(147, 8, "<ele>900</ele>")]) {
      const track = only(await open(gpx(`<trk><trkseg>${points.slice(0, 40).join("")}${broken}${points.slice(40).join("")}</trkseg></trk>`)));
      expect(track.lat).toHaveLength(100);
      expect(track.pieces).toEqual([0]);
      // What the file says about the point that is left out is not told of its neighbour.
      expect(track.ele).toBeNull();
    }
  });

  it("does not walk to the coast of Africa when a device had not found itself yet", async () => {
    const lost = point(0, 0, "<ele>0</ele>");
    const tour = Array.from({ length: 50 }, (_, at) => point(47 + at / 1000, 8, "<ele>500</ele>")).join("");
    const file = await open(gpx(`<trk><trkseg>${lost}${lost}${tour}${lost}</trkseg></trk>`));
    expect(only(file).lat).toHaveLength(50);
    expect(measure(only(file)).length).toBeLessThan(6000);
    // Whoever is really there may cross the equator where the counting begins.
    const sea = Array.from({ length: 21 }, (_, at) => point((at - 10) / 100, 0)).join("");
    expect(only(await open(gpx(`<trk><trkseg>${sea}</trkseg></trk>`))).lat).toHaveLength(21);
  });

  it("takes a time without a zone for world time, whatever this computer thinks", async () => {
    const at = (time: string) => point(47, 8 + Number(time.slice(-2)) / 1000, `<time>${time}</time>`);
    for (const [first, last] of [["2026-05-01T08:00:00", "2026-05-01T09:30:59"], ["2026-05-01 08:00:00", "2026-05-01 09:30:59"]]) {
      const { time } = only(await open(gpx(`<trk><trkseg>${at(first)}${at(last)}</trkseg></trk>`)));
      expect([...(time ?? [])]).toEqual([Date.UTC(2026, 4, 1, 8) / 1000, Date.UTC(2026, 4, 1, 9, 30, 59) / 1000]);
    }
    const { time } = only(await open(gpx(`<trk><trkseg>${point(47, 8, "<time>2026-05-01T08:00:00+02:00</time>")}${point(47, 8.1)}</trkseg></trk>`)));
    expect(time?.[0]).toBe(Date.UTC(2026, 4, 1, 6) / 1000);
  });

  it("reads the letters the way the file says they are written", async () => {
    const tour = (first: string, name = "Grüne Hütte") => `${first}<gpx><trk><name>${name}</name><trkseg>${point(1, 1)}${point(1, 2)}</trkseg></trk></gpx>`;
    const bytes = (text: string, signs: string) => new Blob([Uint8Array.from([...text], (letter) => (letter.charCodeAt(0) < 128 ? letter.charCodeAt(0) : signs.indexOf(letter) + 0xc0))]);
    const latin = "ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ";
    const cyrillic = "АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя";
    expect(only(await readFile(bytes(tour('<?xml version="1.0" encoding="ISO-8859-1"?>'), latin))).name).toBe("Grüne Hütte");
    expect(only(await readFile(bytes(tour("<?xml version='1.0' encoding='windows-1251'?>", "Зимовье"), cyrillic))).name).toBe("Зимовье");
    // Some programs claim one thing and write another, or name an alphabet that nobody knows.
    for (const said of ["utf-16", "UTF8", "x-unheard-of"]) expect(only(await open(tour(`<?xml version="1.0" encoding="${said}"?>`))).name).toBe("Grüne Hütte");
  });

  it("keeps the names of the points of a file apart from the name of the track", async () => {
    const file = await open(gpx(`<metadata><name>Whole file</name></metadata><trk><name>Track</name><trkseg>${point(1, 1, "<name>A point</name>")}${point(1, 2)}</trkseg></trk>`));
    expect(only(file).name).toBe("Track");
  });
});

describe("other formats", () => {
  it("reads TCX and skips points without a place", async () => {
    const place = (lat: number, lon: number, time: string, ele: number, heart: number) =>
      `<Trackpoint><Time>${time}</Time><Position><LatitudeDegrees>${lat}</LatitudeDegrees><LongitudeDegrees>${lon}</LongitudeDegrees></Position><AltitudeMeters>${ele}</AltitudeMeters><HeartRateBpm><Value>${heart}</Value></HeartRateBpm></Trackpoint>`;
    const file = await open(
      `<TrainingCenterDatabase><Activities><Activity Sport="Running"><Lap><Track>${place(47, 8, "2026-05-01T08:00:00Z", 500, 130)}<Trackpoint><Time>2026-05-01T08:00:30Z</Time></Trackpoint>${place(47.01, 8, "2026-05-01T08:01:00Z", 510, 140)}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`,
      "a.tcx",
    );
    const track = only(file);
    expect(track.lat).toHaveLength(2);
    expect([...(track.heart ?? [])]).toEqual([130, 140]);
    expect([...(track.ele ?? [])]).toEqual([500, 510]);
  });

  it("joins the laps of a TCX file into one way, and begins anew after a rest", async () => {
    const at = (lat: number, minutes: number, seconds: number) => `<Trackpoint><Time>2026-05-01T08:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}Z</Time><Position><LatitudeDegrees>${lat}</LatitudeDegrees><LongitudeDegrees>8</LongitudeDegrees></Position></Trackpoint>`;
    const lap = (points: string) => `<Lap><Track>${points}</Track></Lap>`;
    const file = await open(
      `<TrainingCenterDatabase><Activities><Activity Sport="Running">${lap(at(47, 0, 0) + at(47.001, 0, 40))}${lap(at(47.0011, 0, 44) + at(47.002, 1, 20))}${lap(at(47.002, 9, 0) + at(47.003, 9, 40))}</Activity></Activities></TrainingCenterDatabase>`,
      "laps.tcx",
    );
    expect(only(file).lat).toHaveLength(6);
    expect(only(file).pieces).toEqual([0, 4]);
  });

  it("reads KML lines, points and recordings with times", async () => {
    const line = await open(`<kml><Placemark><name>Loop</name><LineString><coordinates>8,47,500 8.01,47,510\n8.02,47,520</coordinates></LineString></Placemark><Placemark><name>Lake</name><Point><coordinates>8,47</coordinates></Point></Placemark></kml>`, "a.kml");
    expect(only(line).name).toBe("Loop");
    expect([...(only(line).ele ?? [])]).toEqual([500, 510, 520]);
    expect(line.stops).toHaveLength(1);
    const timed = await open(`<kml xmlns:gx="g"><Placemark><gx:Track><when>2026-05-01T08:00:00Z</when><when>2026-05-01T08:05:00Z</when><gx:coord>8 47 500</gx:coord><gx:coord>8.01 47 505</gx:coord></gx:Track></Placemark></kml>`, "a.kml");
    expect((only(timed).time?.[1] ?? 0) - (only(timed).time?.[0] ?? 0)).toBe(300);
  });

  it("unpacks gzip and reads UTF-16", async () => {
    const text = gpx(`<trk><trkseg>${point(1, 1)}${point(1, 2)}</trkseg></trk>`);
    const packed = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
    expect(only(await readFile(packed)).lat).toHaveLength(2);
    // With the small half of each letter first or last, and with or without the mark that says so.
    for (const small of [0, 1]) {
      const wide = new Uint8Array(2 + text.length * 2);
      wide.set(small ? [0xfe, 0xff] : [0xff, 0xfe]);
      for (let at = 0; at < text.length; at += 1) wide[2 + at * 2 + small] = text.charCodeAt(at);
      expect(only(await readFile(new Blob([wide]))).lat).toHaveLength(2);
      expect(only(await readFile(new Blob([wide.subarray(2)]))).lat).toHaveLength(2);
    }
    await expect(readFile(new Blob([Uint8Array.from([0x1f, 0x8b, 1, 2, 3])]))).rejects.toThrow("damaged");
  });

  describe("archives", () => {
    const u16 = (value: number) => [value & 255, (value >> 8) & 255];
    const u32 = (value: number) => [...u16(value & 0xffff), ...u16((value >>> 16) & 0xffff)];
    /** Packs files the way every ZIP program does, or stores them as they are. */
    const zip = async (files: Record<string, string | Uint8Array>, squeeze = true): Promise<Blob> => {
      const parts: number[] = [];
      const table: number[] = [];
      let count = 0;
      for (const [name, text] of Object.entries(files)) {
        const plain = typeof text === "string" ? new TextEncoder().encode(text) : text;
        const packed = squeeze ? new Uint8Array(await new Response(new Blob([Uint8Array.from(plain)]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()) : plain;
        const title = [...new TextEncoder().encode(name)];
        const facts = [...u16(20), ...u16(0), ...u16(squeeze ? 8 : 0), ...u32(0), ...u32(0), ...u32(packed.length), ...u32(plain.length), ...u16(title.length), ...u16(0)];
        table.push(...u32(0x02014b50), ...u16(20), ...facts, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(parts.length), ...title);
        parts.push(...u32(0x04034b50), ...facts, ...title, ...packed);
        count += 1;
      }
      return new Blob([Uint8Array.from([...parts, ...table, ...u32(0x06054b50), ...u32(0), ...u16(count), ...u16(count), ...u32(table.length), ...u32(parts.length), ...u16(0)])]);
    };
    const tour = (lat: number, name = "") => gpx(`<trk>${name && `<name>${name}</name>`}<trkseg>${point(lat, 1)}${point(lat, 2)}</trkseg></trk>`);

    it("open like the file inside them", async () => {
      expect(only(await readFile(await zip({ "activity_123.gpx": tour(1) }))).lat[0]).toBe(1);
      expect(only(await readFile(await zip({ "doc.kml": "<kml><Placemark><LineString><coordinates>8,47,500 8.01,47,510</coordinates></LineString></Placemark></kml>", "files/icon.png": "x" }, false))).ele?.[1]).toBe(510);
    });

    it("offer every route in them, named after its file when it has no name", async () => {
      const { tracks } = await readFile(await zip({ "workout-routes/route_2026-05-01.gpx": tour(1), "workout-routes/route_2026-05-02.gpx": tour(2, "Round the lake"), "__MACOSX/._route.gpx": "junk", "export.xml": "<a/>", "broken.gpx": "not a route" }));
      expect(tracks.map(({ name }) => name)).toEqual(["route_2026-05-01", "Round the lake"]);
    });

    it("open recordings that are packed twice", async () => {
      const packed = new Uint8Array(await new Response(new Blob([tour(3)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
      const { tracks } = await readFile(await zip({ "activities/42.gpx.gz": packed, "activities/43.gpx": tour(4), "photos/1.jpg.gz": "x" }));
      expect(tracks.map(({ name, lat }) => [name, lat[0]])).toEqual([
        ["42", 3],
        ["43", 4],
      ]);
    });

    it("say what is wrong with them", async () => {
      await expect(readFile(await zip({ "readme.txt": "Hello" }))).rejects.toThrow("No route was found");
      const whole = new Uint8Array(await (await zip({ "a.gpx": tour(1) })).arrayBuffer());
      await expect(readFile(new Blob([whole.subarray(0, whole.length - 30)]))).rejects.toThrow("damaged");
      // Thirty bytes that claim to hold a hundred megabytes and more.
      const flood = new Blob([new Uint8Array(101 * 1024 * 1024)]).stream().pipeThrough(new CompressionStream("gzip"));
      await expect(readFile(await new Response(flood).blob())).rejects.toThrow("25 MB");
    });
  });

  describe("FIT", () => {
    const u16 = (value: number) => [value & 255, (value >> 8) & 255];
    const u32 = (value: number) => [...u16(value & 0xffff), ...u16((value >>> 16) & 0xffff)];
    const half = (degrees: number) => Math.round((degrees * 2 ** 31) / 180) >>> 0;
    // Definition 0: record with time, lat, lon, height, heart rate. Definition 1: event.
    const definitions = [0x40, 0, 0, ...u16(20), 5, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 2, 2, 0x84, 3, 1, 0x02, 0x41, 0, 0, ...u16(21), 3, 253, 4, 0x86, 0, 1, 0x00, 1, 1, 0x00];
    const record = (time: number, lat: number, lon: number, height: number, heart: number) => [0, ...u32(time), ...u32(half(lat)), ...u32(half(lon)), ...u16(height), heart];
    const file = (records: readonly number[], long = definitions.length + records.length) => [14, 0x10, 0, 0, ...u32(long), 0x2e, 0x46, 0x49, 0x54, 0, 0, ...definitions, ...records];
    const read = async (bytes: readonly number[]) => only(await readFile(new Blob([Uint8Array.from(bytes)])));

    it("is read with a stopped clock and values that are missing", async () => {
      const records = [
        ...record(1000, 47, 8, (500 + 500) * 5, 120),
        ...record(1010, 47.001, 8, 0xffff, 121),
        ...[0, ...u32(1012), ...u32(0x7fffffff), ...u32(0x7fffffff), ...u16(0xffff), 0xff],
        ...[1, ...u32(1015), 0, 1],
        ...record(2000, 47.0011, 8, (520 + 500) * 5, 122),
        ...record(2010, 47.0021, 8, (530 + 500) * 5, 0xff),
      ];
      const track = await read([...file(records), 0, 0]);
      expect(track.lat).toHaveLength(4);
      expect(track.pieces).toEqual([0, 2]);
      expect(track.lat[0]).toBeCloseTo(47, 5);
      expect(track.ele?.[0]).toBeCloseTo(500, 3);
      expect(Number.isNaN(track.ele?.[1])).toBe(true);
      expect((track.time?.[1] ?? 0) - (track.time?.[0] ?? 0)).toBe(10);
      expect(new Date((track.time?.[0] ?? 0) * 1000).toISOString()).toBe("1989-12-31T00:16:40.000Z");
    });

    it("is read up to where it breaks off", async () => {
      const records = [0, 1, 2].flatMap((step) => record(1000 + step * 10, 47 + step / 1000, 8, 5000, 120));
      const whole = file(records);
      // Cut at every byte of the last point: it is left out, and nothing else is.
      for (let missing = 1; missing <= 16; missing += 1) {
        const { lat } = await read(whole.slice(0, whole.length - missing));
        expect(lat).toHaveLength(2);
        expect(lat[1]).toBeCloseTo(47.001, 5);
      }
      // The battery was empty before the device could write how long the file is.
      expect((await read(file(records, 0))).lat).toHaveLength(3);
    });
  });

  it("does not take a lost heart strap for a pulse", async () => {
    const at = (step: number, heart: number) => point(47, 8 + step / 100, `<extensions><hr>${heart}</hr></extensions>`);
    const { heart } = only(await open(gpx(`<trk><trkseg>${at(0, 120)}${at(1, 0)}${at(2, 124)}</trkseg></trk>`)));
    expect([...(heart ?? [])].map((beats) => (Number.isNaN(beats) ? null : beats))).toEqual([120, null, 124]);
    expect(only(await open(gpx(`<trk><trkseg>${at(0, 0)}${at(1, 0)}</trkseg></trk>`))).heart).toBeNull();
  });

  it("does not read files that are too large", async () => {
    await expect(readFile({ size: largestFile + 1 } as Blob)).rejects.toThrow("25 MB");
  });
});

describe("GeoJSON", () => {
  it("reads lon before lat, keeps heights and does not count descents as ascent", () => {
    const track = only(readGeoJson('{"type":"LineString","coordinates":[[2,40,21],[2,41,56],[2,42,11]]}'));
    expect([...track.lat]).toEqual([40, 41, 42]);
    const route = measure(track);
    expect(route.ascent).toBe(35);
    expect(route.z).not.toBeNull();
    // North is up on the map.
    expect(route.y[1]).toBeLessThan(route.y[0]);
  });

  it("keeps separate lines in the order of the file and begins with the densest one", () => {
    const input = JSON.stringify({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "GeometryCollection",
            geometries: [
              { type: "Point", coordinates: [0, 0] },
              {
                type: "MultiLineString",
                coordinates: [
                  [[-100, 0], [-90, 0]],
                  [[179.5, 0, 3], [-179.5, 0, 9], [-179.5, 0, 9]],
                  [[0, 0], [0, 1], [0, 2]],
                ],
              },
            ],
          },
        },
      ],
    });
    const file = readGeoJson(input);
    const pieces = choices(file).filter((choice) => choice.piece !== null);
    expect(pieces).toHaveLength(3);
    expect(chosen(file, pieces[0]).lon[0]).toBe(-100);
    expect(firstChoice(file).piece).toBe(1);
    const route = measure(only(file));
    expect(route.length).toBeCloseTo(111195, 0);
    expect(route.ascent).toBe(6);
    expect(measure(only(file), true).ascent).toBe(0);
  });

  it("reports damaged positions instead of guessing", () => {
    for (const place of [null, "12", {}, [1], [true, 2], [[0], 3], ["1", 2], [1, "2"], [1, 2, "3"]]) {
      expect(() => readGeoJson(JSON.stringify({ type: "LineString", coordinates: [place, [3, 1]] }))).toThrow("invalid coordinates");
    }
    expect(() => readGeoJson("{nonsense")).toThrow("Invalid GeoJSON");
    expect(() => readGeoJson('{"type":"LineString","coordinates":[[0,0,1e308],[1,1,2]]}')).toThrow("invalid coordinates");
  });

  it("reads times and pulse from both places in which programs write them", () => {
    const coordinates = [[8, 47], [8.01, 47], [8.02, 47]];
    const times = ["2026-05-01T08:00:00Z", "2026-05-01T08:05:00Z", "2026-05-01T08:10:00Z"];
    for (const properties of [{ coordTimes: times, heartRates: [120, null, 130] }, { coordinateProperties: { times, heart: [120, null, 130] } }, { coordinateProperties: { times: [times], heartRates: [[120, null, 130]] } }]) {
      const track = only(readGeoJson(JSON.stringify({ type: "Feature", properties, geometry: { type: "MultiLineString", coordinates: [coordinates] } })));
      expect((track.time?.[2] ?? 0) - (track.time?.[0] ?? 0)).toBe(600);
      expect([track.heart?.[0], track.heart?.[2]]).toEqual([120, 130]);
      expect(measure(track).heart?.[1]).toBeCloseTo(125, 0);
    }
  });

  it("does not follow endless nesting", () => {
    let shape: unknown = { type: "LineString", coordinates: [[0, 0], [1, 1]] };
    for (let depth = 0; depth < 60; depth += 1) shape = { type: "GeometryCollection", geometries: [shape] };
    expect(() => readGeoJson(JSON.stringify(shape))).toThrow();
  });
});

it("measures a degree at the equator, also across the date line", () => {
  expect(distance({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 })).toBeCloseTo(111195, 0);
  const middle = middleOf([{ lat: [0, 0], lon: [179.5, -179.5] }]);
  expect(Math.abs(middle.lon)).toBeCloseTo(180, 6);
  const { flat, globe } = projection(middle);
  expect(flat(0, -179.5)[0]).toBeGreaterThan(flat(0, 179.5)[0]);
  const back = globe(...flat(12.5, 179.9));
  expect(back.lat).toBeCloseTo(12.5, 9);
  expect(back.lon).toBeCloseTo(179.9, 9);
});
