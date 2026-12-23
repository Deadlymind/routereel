// What people take home: every kind of file in every size, read back from the disk.
import { expect, type Page, test } from "@playwright/test";
import { editor, main, open, rested, saved, stageAtRest, tab } from "./editor";
import { gpx, gpxOf, hill, metresBetween, pointsOf, type Spot, setOut } from "./files";
import { drawAll, type Film, framesGiven, grid, lay, noteFrames, readFilm } from "./film";
import type { Sample } from "./samples";
import { settle, shoot, watch } from "./site";

const field = (page: Page, name: string) => page.getByRole("combobox", { name });
const seconds = (page: Page) => page.getByRole("spinbutton", { name: "Duration" });
async function withoutPhotos(page: Page): Promise<void> {
  await tab(page, "Photos").click();
  for (let left = 3; left > 0; left -= 1) await page.getByRole("button", { name: /^Remove the photo/ }).first().click();
}
/** One picture after the other, each at its moment, from the first to the last. */
function evenly({ pictures, length }: Film, fps: number, seconds: number): void {
  expect(pictures).toHaveLength(Math.round(seconds * fps));
  expect(length).toBeCloseTo(seconds, 2);
  expect(pictures[0].key).toBe(true);
  // WebM counts in milliseconds.
  for (const [index, { time, size }] of pictures.entries()) {
    expect(Math.abs(time - index / fps)).toBeLessThan(0.0006);
    expect(size).toBeGreaterThan(0);
  }
}
const megabytes = ({ length }: Buffer) => `${(length / 1e6).toFixed(1)} MB`;

test.describe("films", () => {
  test("come out whole just as the editor sets them up, in 1080p with every photo", async ({ page }) => {
    test.setTimeout(300_000);
    const problems = watch(page);
    await editor(page);
    await expect(page.getByText("1,920 × 1,080 pixels")).toBeVisible();
    await expect(page.getByText("With 3 photos it runs for 0:27.")).toBeVisible();
    const begin = Date.now();
    const { name, bytes } = await saved(page, () => main(page).click(), 240_000);
    console.log(`1080p, 27.2 seconds: ${megabytes(bytes)} in ${Math.round((Date.now() - begin) / 1000)} s`);
    expect(name).toBe("The ridge loop.mp4");
    const film = readFilm(bytes);
    expect(film).toMatchObject({ kind: "mp4", width: 1920, height: 1080, dates: [] });
    evenly(film, 30, 27.2);
    expect(await drawAll(page, bytes, film)).toMatchObject({ problem: null, drawn: 816, sizes: ["1920 × 1080"] });
    expect(problems).toEqual([]);
  });

  test("come out whole when they are as long as they can be", async ({ page }) => {
    test.setTimeout(600_000);
    await editor(page);
    await seconds(page).fill("60");
    await expect(page.getByText("With 3 photos it runs for 1:07.")).toBeVisible();
    const begin = Date.now();
    const { bytes } = await saved(page, () => main(page).click(), 480_000);
    console.log(`1080p, 67.2 seconds: ${megabytes(bytes)} in ${Math.round((Date.now() - begin) / 1000)} s`);
    const film = readFilm(bytes);
    expect(film).toMatchObject({ kind: "mp4", width: 1920, height: 1080 });
    evenly(film, 30, 67.2);
    expect(await drawAll(page, bytes, film)).toMatchObject({ problem: null, drawn: 2016, sizes: ["1920 × 1080"] });
  });

  test("have sixty pictures in every second when asked to, in both formats", async ({ page }) => {
    test.setTimeout(400_000);
    await editor(page);
    await withoutPhotos(page);
    await field(page, "Frame rate").selectOption("60");
    for (const [format, size, long, wide, high] of [["mp4", "1080p", 6, 1920, 1080], ["webm", "720p", 4, 1280, 720]] as const) {
      await field(page, "Format").selectOption(format);
      await field(page, "Size").selectOption(size);
      await seconds(page).fill(String(long));
      const begin = Date.now();
      const { name, bytes } = await saved(page, () => main(page).click(), 180_000);
      console.log(`${size}, ${long} seconds, 60 pictures a second, ${format}: ${megabytes(bytes)} in ${Math.round((Date.now() - begin) / 1000)} s`);
      expect(name).toBe(`The ridge loop.${format}`);
      const film = readFilm(bytes);
      expect(film).toMatchObject({ kind: format, width: wide, height: high, dates: [] });
      evenly(film, 60, long);
      const seen = await drawAll(page, bytes, film);
      expect(seen).toMatchObject({ problem: null, drawn: long * 60, sizes: [`${wide} × ${high}`] });
      // Sixty different ones, and not thirty of them twice.
      console.log(`${seen.moving} of ${seen.drawn} show something new`);
      expect(seen.moving / seen.drawn).toBeGreaterThan(0.75);
    }
  });

  test("come out whole in 1440p and in 4K", async ({ page }) => {
    test.setTimeout(400_000);
    await editor(page);
    await withoutPhotos(page);
    await seconds(page).fill("3");
    for (const [size, wide, high] of [["1440p", 2560, 1440], ["4K", 3840, 2160]] as const) {
      await field(page, "Size").selectOption(size);
      await expect(page.getByText(`${wide.toLocaleString("en")} × ${high.toLocaleString("en")} pixels`)).toBeVisible();
      const begin = Date.now();
      const { bytes } = await saved(page, () => main(page).click(), 180_000);
      const film = readFilm(bytes);
      console.log(`${size}, 3 seconds, ${film.kind}: ${megabytes(bytes)} in ${Math.round((Date.now() - begin) / 1000)} s`);
      expect(film).toMatchObject({ width: wide, height: high });
      evenly(film, 30, 3);
      expect(await drawAll(page, bytes, film)).toMatchObject({ problem: null, drawn: 90, sizes: [`${wide} × ${high}`] });
    }
  });
});

test("posters are the same picture on every paper, up to A2", async ({ page }) => {
  test.setTimeout(300_000);
  const problems = watch(page);
  await editor(page);
  await page.getByRole("radio", { name: "Poster" }).check();
  const [columns, rows] = [24, 34];
  let first: number[] = [];
  for (const [paper, wide, high] of [["A4", 2480, 3508], ["A3", 3508, 4961], ["A2", 4961, 7016]] as const) {
    await page.getByRole("radio", { name: paper, exact: true }).check();
    await expect(page.getByText(`${wide.toLocaleString("en")} × ${high.toLocaleString("en")} pixels`)).toBeVisible();
    const begin = Date.now();
    const { name, bytes } = await saved(page, () => main(page, "Save poster").click(), 120_000);
    console.log(`${paper}: ${megabytes(bytes)} in ${Math.round((Date.now() - begin) / 1000)} s`);
    expect(name).toBe("The ridge loop.png");
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([wide, high]);
    const cells = await grid(page, bytes, columns, rows);
    if (!first.length) first = cells;
    // No corner is empty, and nothing stands anywhere else than on the small sheet.
    const apart = cells.map((value, index) => Math.abs(value - first[index]));
    console.log(`${paper} and A4 differ by ${(apart.reduce((sum, one) => sum + one, 0) / apart.length).toFixed(2)}, at most ${Math.max(...apart).toFixed(1)} of 255`);
    expect(apart.reduce((sum, one) => sum + one, 0) / apart.length).toBeLessThan(2);
    expect(Math.max(...apart)).toBeLessThan(24);
    expect(new Set(cells.map((value) => Math.round(value / 8))).size).toBeGreaterThan(12);
    if (paper !== "A2") continue;
    // The largest one as it is, pixel by pixel: the lower edge with the numbers, and a piece of the map.
    const address = await lay(page, bytes);
    for (const [part, x, y] of [["foot", 0, 5900], ["map", 1700, 1500]] as const) {
      await page.evaluate(
        async ({ address, x, y }) => {
          const picture = document.createElement("img");
          picture.id = "sheet";
          picture.src = URL.createObjectURL(new Blob([await (await fetch(address)).arrayBuffer()], { type: "image/png" }));
          await picture.decode();
          picture.style.cssText = `position:fixed;left:${-x}px;top:${-y}px;max-width:none;z-index:2147483647`;
          document.body.append(picture);
        },
        { address, x, y },
      );
      await shoot(page, `app-a2-${part}`);
      await page.evaluate(() => document.querySelector("#sheet")?.remove());
    }
  }
  expect(problems).toEqual([]);
});

test("numbers leave out what a recording does not tell", async ({ page }) => {
  await editor(page);
  // Two level walks of two kilometres each. Between them lie an hour, nine hundred metres and a climb of four hundred, perhaps in a cable car.
  const step = 50 / 111_194.93;
  const walk = (lat: number, ele: number, start: number): Spot[] => Array.from({ length: 41 }, (_, index) => ({ lat: lat + index * step, lon: 7.9, ele, time: start + index * 25, heart: 120 }));
  const parts = [walk(46.5, 500, setOut), walk(46.526, 900, setOut + 4600)];
  await open(page, gpxOf(parts, "Cable car", "cable-car.gpx"));
  await rested(page);
  await page.getByRole("checkbox", { name: "Hide where the route begins and ends" }).uncheck();
  const facts = page.locator(".facts");
  for (const [name, value] of [["Distance", "4.00 km"], ["Ascent", "0 m"], ["High point", "900 m"], ["Time", "33:20"], ["Average pace", "8:20 min/km"], ["Track points", "82"]]) {
    await expect(facts.locator("div", { has: page.getByText(name, { exact: true }) })).toHaveText(`${name}${value}`);
  }
  await settle(page, 600);
  await shoot(page, "app-break");
  // The same on the poster, and the saved route still has its two parts.
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Save route as GPX" }).click());
  const text = bytes.toString("utf8");
  expect(text.match(/<trkseg>/g)).toHaveLength(2);
  expect(pointsOf(text)).toHaveLength(82);
  await page.getByRole("radio", { name: "Poster" }).check();
  await page.getByRole("radio", { name: "SVG" }).check();
  const drawing = (await saved(page, () => main(page, "Save poster").click())).bytes.toString("utf8");
  const words = [...drawing.matchAll(/<text[^>]*>([^<]*)</g)].map(([, word]) => word);
  for (const word of ["4.0", "0", "900", "8:20"]) expect(words).toContain(word);
  await settle(page, 600);
  await shoot(page, "app-break-poster");
});

test("nothing in any file tells one hidden start from another", async ({ page }) => {
  test.setTimeout(240_000);
  const walk = hill();
  const last = walk.length - 1;
  /** Leaves by the other door: the first and the last hundred metres run elsewhere, higher up, with a fast heart, and half an hour earlier or later. */
  const other = walk.map((spot, index): Spot => {
    const near = index <= 5 ? index : last - index <= 5 ? last - index : -1;
    if (near < 0) return spot;
    const inwards = index <= 5 ? 1 : -1;
    const aside = near ? 0.0004 * inwards : 0;
    return { lat: spot.lat + aside * 0.3, lon: spot.lon + aside, ele: (spot.ele ?? 0) + 90 + near * 7, time: (spot.time ?? 0) - inwards * 1800, heart: 190 };
  });
  const summit = '<wpt lat="46.525" lon="7.9279"><name>Top</name></wpt>';
  const home = `<wpt lat="${walk[0].lat}" lon="${walk[0].lon}"><name>Front door of the Millers</name></wpt>`;
  const file = (spots: readonly Spot[], more: string): Sample => {
    const { buffer, ...rest } = gpx(spots, "Over the hill", "over-the-hill.gpx");
    return { ...rest, buffer: Buffer.from(buffer.toString("utf8").replace("<trk>", `${more}<trk>`)) };
  };

  /** Opens a walk in an editor that knows of no other, and saves everything there is. */
  const takeHome = async (sample: Sample) => {
    await page.goto("/privacy/");
    await expect(page.locator(".kept-here")).not.toContainText("Looking into the storage");
    const clear = page.getByRole("button", { name: "Clear saved work" });
    if (await clear.isVisible()) await clear.click();
    await expect(page.getByText("At the moment, no work is kept in this browser.")).toBeVisible();
    await editor(page);
    // Where the circles lie is chance. Here they lie in the same place both times.
    await page.evaluate(() => {
      Math.random = () => 0.42;
    });
    await open(page, sample);
    await expect(page.getByText("over-the-hill.gpx is open.")).toBeVisible();
    await rested(page);
    await page.getByRole("button", { name: "Move circles" }).click();
    await rested(page);
    await noteFrames(page);
    const files = new Map<string, Buffer>();
    const keep = async (what: string, act: () => Promise<unknown>) => {
      const { name, bytes } = await saved(page, act);
      files.set(`${what}: ${name}`, bytes);
    };
    const preview = await stageAtRest(page);
    await keep("route", () => page.getByRole("button", { name: "Save route as GPX" }).click());
    await keep("frame", () => page.getByRole("button", { name: "Save frame as PNG" }).click());
    await field(page, "Size").selectOption("720p");
    await seconds(page).fill("3");
    for (const format of ["mp4", "webm"]) {
      await field(page, "Format").selectOption(format);
      await keep("film", () => main(page).click());
    }
    await page.getByRole("radio", { name: "Poster" }).check();
    await keep("poster", () => main(page, "Save poster").click());
    await page.getByRole("radio", { name: "SVG" }).check();
    await keep("poster", () => main(page, "Save poster").click());
    return { preview, files, frames: await framesGiven(page) };
  };

  const [one, two] = [await takeHome(file(walk, summit)), await takeHome(file(other, home + summit))];
  expect([...one.files.keys()]).toEqual(["route: Over the hill.gpx", "frame: Over the hill.png", "film: Over the hill.mp4", "film: Over the hill.webm", "poster: Over the hill.png", "poster: Over the hill.svg"]);
  expect([...two.files.keys()]).toEqual([...one.files.keys()]);
  // The place on the hill is told, the one at the door is not.
  expect(one.files.get("poster: Over the hill.svg")?.includes("Top")).toBe(true);
  const different: string[] = [];
  for (const [name, bytes] of one.files) {
    const twin = two.files.get(name) as Buffer;
    if (!bytes.equals(twin)) different.push(`${name}: ${bytes.length} and ${twin.length} bytes, from byte ${bytes.findIndex((value, at) => value !== twin[at])} on`);
    for (const secret of ["Miller", "over-the-hill"]) expect(twin.includes(secret), `${secret} in ${name}`).toBe(false);
  }
  // The encoder for H.264 does not write the same file twice, not even from the same pictures. So this one is judged by all that the encoder learns:
  // size and quality, and of each picture the time, the length and every pixel. That is the same both times, for MP4 and for WebM.
  expect(different.filter((one) => !one.startsWith("film: Over the hill.mp4"))).toEqual([]);
  expect(one.frames).toHaveLength(2 * (1 + 90));
  expect(two.frames).toEqual(one.frames);
  // And what lies in the two files is the same film, but for the blur of the encoder.
  const [mine, theirs] = [one, two].map(({ files }) => files.get("film: Over the hill.mp4") as Buffer);
  const [ours, others] = [readFilm(mine), readFilm(theirs)];
  const told = ({ pictures, ...film }: Film) => ({ ...film, pictures: pictures.map(({ time, key }) => ({ time, key })) });
  expect(told(others)).toEqual(told(ours));
  await drawAll(page, mine, ours, "keep");
  const seen = await drawAll(page, theirs, others, "compare");
  console.log(`The colours of the two MP4 films differ by ${seen.apart.toFixed(3)} on average and by ${seen.most} at most, of 255`);
  expect(seen).toMatchObject({ problem: null, drawn: 90 });
  expect(seen.apart).toBeLessThan(1);
  expect(two.preview).toBe(one.preview);
  // And what is there keeps its distance.
  const kept = pointsOf((two.files.get("route: Over the hill.gpx") as Buffer).toString("utf8"));
  for (const end of [walk[0], walk[last]]) expect(Math.min(...kept.map((spot) => metresBetween(spot, end)))).toBeGreaterThan(195);
  // Pictures carry nothing but their pixels.
  for (const [name, bytes] of two.files) {
    if (!name.endsWith(".png")) continue;
    const chunks = new Set<string>();
    for (let at = 8; at < bytes.length; at += bytes.readUInt32BE(at) + 12) chunks.add(bytes.toString("latin1", at + 4, at + 8));
    expect([...chunks].filter((chunk) => !["IHDR", "sRGB", "gAMA", "cHRM", "iCCP", "pHYs", "IDAT", "IEND"].includes(chunk))).toEqual([]);
  }
  for (const name of ["film: Over the hill.mp4", "film: Over the hill.webm"]) expect(readFilm(two.files.get(name) as Buffer).dates).toEqual([]);
});
