// The journeys this app is for: open a route, change something, take a file home.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { choose, editor, main, open, pixels, placeOf, rested, ridge, saved, stageAtRest, tab } from "./editor";
import { gpx, hill, metresBetween, photo, pointsOf, setOut, zip } from "./files";
import { lay } from "./film";
import type { Sample } from "./samples";
import { overflow, settle, shoot, watch } from "./site";

/** From the next page on, writes down which work and which shape can be seen, from the first frame. */
async function noteOpenings(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const openings: string[] = [];
    Object.assign(window, { openings });
    const look = () => {
      const name = document.querySelector(".bar-name strong");
      const picture = document.querySelector(".stage-picture")?.getBoundingClientRect();
      if (name && picture?.width && getComputedStyle(name).visibility === "visible") {
        const now = `${name.textContent} ${picture.width < 100 ? "tiny" : (picture.width / picture.height).toFixed(2)}`;
        if (now !== openings.at(-1)) openings.push(now);
      }
      requestAnimationFrame(look);
    };
    look();
  });
}
const openings = (page: Page) => page.evaluate(() => (window as unknown as { openings: string[] }).openings);
/** From the next page on, the storage of the browser takes every question and never answers. Some private windows and broken profiles are like that. */
const silence = (page: Page) =>
  page.addInitScript(() => {
    IDBFactory.prototype.open = () => new EventTarget() as IDBOpenDBRequest;
  });
/** Under which names this browser keeps something of the app. */
const held = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((done, fail) => {
        const request = indexedDB.open("loadout");
        request.onerror = () => fail(request.error);
        request.onsuccess = () => {
          const keys = request.result.transaction("drafts").objectStore("drafts").getAllKeys();
          keys.onerror = () => fail(keys.error);
          keys.onsuccess = () => {
            request.result.close();
            done(keys.result.map(String).filter((key) => key.startsWith("routereel")));
          };
        };
      }),
  );
/** What the stage shows, once the photos of the sample are on the map as well. */
async function picture(page: Page): Promise<number> {
  await expect(page.locator(".post canvas")).toHaveCount(3);
  return stageAtRest(page);
}

/** The dark band of the colours called "Meadow". */
const forest = [30, 59, 47];
/** Plays a film in the page and reports its size, its length and what can be seen at some of its moments. */
async function watchFilm(page: Page, film: Buffer, type: string, moments: number[]) {
  await page.evaluate(
    async ({ address, kind }) => {
      const video = document.createElement("video");
      video.muted = true;
      video.id = "film";
      video.src = URL.createObjectURL(new Blob([await (await fetch(address)).arrayBuffer()], { type: kind }));
      video.style.cssText = "position:fixed;inset:0;margin:auto;max-width:100%;max-height:100%;z-index:2147483647;background:#777";
      document.body.append(video);
      await new Promise((done, fail) => {
        video.onloadeddata = done;
        video.onerror = () => fail(new Error(video.error?.message ?? "The film does not play"));
      });
    },
    { address: await lay(page, film), kind: type },
  );
  const seen = [];
  for (const [index, moment] of moments.entries()) {
    seen.push(
      await page.evaluate(async (at) => {
        const video = document.querySelector("#film") as HTMLVideoElement;
        await new Promise((done) => {
          video.onseeked = done;
          video.currentTime = at;
        });
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = Math.round((320 * video.videoHeight) / video.videoWidth);
        const brush = canvas.getContext("2d") as CanvasRenderingContext2D;
        brush.drawImage(video, 0, 0, canvas.width, canvas.height);
        const { data } = brush.getImageData(0, 0, canvas.width, canvas.height);
        let red = 0;
        let sum = 0;
        for (let pixel = 0; pixel < data.length; pixel += 4) {
          if (data[pixel] > 150 && data[pixel + 1] < 110 && data[pixel + 2] < 100) red += 1;
          sum = (sum * 31 + data[pixel] + data[pixel + 1] * 3) % 1_000_003;
        }
        // The lowest strip of the film, between the numbers: always forest green.
        const wide = Math.round(canvas.width * 0.06);
        const { data: strip } = brush.getImageData(Math.round(canvas.width * 0.24), Math.round(canvas.height * 0.97), wide, 2);
        const forest = [0, 0, 0];
        for (let at = 0; at < strip.length; at += 1) if (at % 4 < 3) forest[at % 4] += strip[at] / (strip.length / 4);
        const frame = new VideoFrame(video);
        const space = JSON.stringify(frame.colorSpace);
        frame.close();
        return { red, sum, forest: forest.map(Math.round), space };
      }, moment),
    );
    await page.waitForTimeout(80);
    await shoot(page, `film-${type.split("/")[1]}-${index + 1}`);
  }
  const facts = await page.evaluate(() => {
    const video = document.querySelector("#film") as HTMLVideoElement;
    const { videoWidth: width, videoHeight: height, duration } = video;
    URL.revokeObjectURL(video.src);
    video.remove();
    return { width, height, duration };
  });
  console.log(`${type}: the forest is ${seen.map(({ forest }) => forest.join(" ")).join(", ")} and should be ${forest.join(" ")}. Colours of the film: ${seen[0].space}`);
  // A film that says something wrong about its colours looks fine to every other check.
  for (const one of seen) for (const [at, value] of forest.entries()) expect(Math.abs(one.forest[at] - value)).toBeLessThan(8);
  return { ...facts, seen };
}

test.describe("the home page", () => {
  test("walks along the ridge with the keys alone, and takes the place along into the editor", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await settle(page, 600);
    const slider = ridge(page);
    for (let presses = 0; presses < 40 && !(await slider.evaluate((element) => element === document.activeElement)); presses += 1) await page.keyboard.press("Tab");
    await expect(slider).toBeFocused();
    await page.keyboard.press("Home");
    await expect(slider).toHaveAttribute("aria-valuetext", /^0\.00 km/);
    await page.keyboard.press("End");
    await expect(slider).toHaveAttribute("aria-valuenow", "100");
    await expect(slider).toHaveAttribute("aria-valuetext", /^17\.\d\d km/);
    await page.keyboard.press("PageDown");
    await page.keyboard.press("PageDown");
    await page.keyboard.press("Shift+ArrowLeft");
    await expect(slider).toHaveAttribute("aria-valuenow", "75");
    const [place] = ((await slider.getAttribute("aria-valuetext")) ?? "").split(",");
    await shoot(page, "app-home-walked");
    await page.getByRole("button", { name: "Open this route in the editor" }).press("Enter");
    await page.waitForURL("**/editor/");
    await expect(main(page)).toBeEnabled({ timeout: 20_000 });
    // Both show the same point of the way. The editor leaves the first metres out and counts from where the visible part begins.
    const apart = async () => Math.abs(Number.parseFloat(((await ridge(page).getAttribute("aria-valuetext")) ?? "").split(",")[0]) - Number.parseFloat(place));
    await expect.poll(apart).toBeLessThan(0.45);
    expect(problems).toEqual([]);
  });

  test("moves the marker with the mouse, turns the map, and grows the circle around home", async ({ page }) => {
    await page.goto("/");
    await settle(page, 2200);
    const box = await ridge(page).boundingBox();
    if (!box) throw new Error("No ridge");
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.8);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 8 });
    await page.mouse.up();
    expect(await placeOf(page)).toBe(60);
    const map = page.getByRole("img", { name: "Relief map of the sample route" });
    await map.hover({ position: { x: 900, y: 300 } });
    await page.mouse.down();
    await page.mouse.move(1100, 260, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    await shoot(page, "app-home-turned");
    const radius = page.getByRole("slider", { name: "Hidden around home" });
    await radius.scrollIntoViewIfNeeded();
    await expect(radius).toHaveValue("200");
    const circle = page.getByRole("img", { name: /^Map with the whole route/ });
    const map2 = await circle.boundingBox();
    if (!map2) throw new Error("No map");
    const knob = await page.locator(".hidden-knob").boundingBox();
    if (!knob) throw new Error("No knob");
    await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2);
    await page.mouse.down();
    await page.mouse.move(knob.x + knob.width / 2 + 60, knob.y + knob.height / 2 + 60, { steps: 6 });
    await page.mouse.up();
    expect(Number(await radius.inputValue())).toBeGreaterThan(280);
    await shoot(page, "app-home-circle");
  });

  test("carries a file over into the editor, private from the first moment", async ({ page }) => {
    await page.goto("/");
    await settle(page);
    await choose(page, page.getByRole("button", { name: "Open a GPS file" }).first(), gpx(hill()));
    await page.waitForURL("**/editor/");
    await expect(page.getByText("over-the-hill.gpx is open.")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".bar-name strong")).toHaveText("over-the-hill");
    await expect(page.getByRole("button", { name: "200 m around start and finish hidden" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Hide where the route begins and ends" })).toBeChecked();
  });

  test("says so when the storage of the browser does not answer, and opens the sample all the same", async ({ page }) => {
    await silence(page);
    await page.goto("/");
    await settle(page);
    await choose(page, page.getByRole("button", { name: "Open a GPS file" }).first(), gpx(hill()));
    await expect(page.getByText("This browser refuses to store anything, so the file cannot be handed to the editor.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Open the editor and choose the file there.")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/");
    await page.getByRole("button", { name: "Open this route in the editor" }).click();
    await page.waitForURL("**/editor/", { timeout: 15_000 });
    await expect(page.locator(".bar-name strong")).toHaveText("Sample trail", { timeout: 15_000 });
    await expect(main(page)).toBeEnabled({ timeout: 20_000 });
  });
});

test.describe("the editor", () => {
  test("changes the picture, and takes changes back and forth", async ({ page }) => {
    const problems = watch(page);
    await editor(page);
    const first = await picture(page);
    // Somebody who only passes through a number field has changed nothing.
    await page.getByRole("spinbutton", { name: "Duration" }).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
    await tab(page, "Map").click();
    await page.getByRole("radio", { name: "Night hike" }).check();
    const night = await picture(page);
    expect(night).not.toBe(first);
    await page.getByRole("radio", { name: "Slope" }).check();
    expect(await picture(page)).not.toBe(night);
    await tab(page, "Text").click();
    const title = page.getByRole("textbox", { name: "Title" });
    await expect(title).toHaveValue("The ridge loop");
    await title.fill("Twice round the lake");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(title).toHaveValue("The ridge loop");
    // Typing goes on in the field, so the keys for undo are tried outside of it.
    await ridge(page).focus();
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    expect(await picture(page)).toBe(first);
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
    await page.keyboard.press("ControlOrMeta+Shift+z");
    expect(await picture(page)).toBe(night);
    await page.keyboard.press("ControlOrMeta+y");
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(title).toHaveValue("Twice round the lake");
    // Inside the field the keys do the same, and stop when nothing is left. The browser's own undo would double the title there.
    await title.click();
    await page.keyboard.press("End");
    await page.keyboard.type(", and home");
    await expect(title).toHaveValue("Twice round the lake, and home");
    for (let press = 0; press < 8; press += 1) await page.keyboard.press("ControlOrMeta+z");
    await expect(title).toHaveValue("The ridge loop");
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
    expect(await picture(page)).toBe(first);
    for (let press = 0; press < 8; press += 1) await page.keyboard.press("ControlOrMeta+y");
    await expect(title).toHaveValue("Twice round the lake, and home");
    await expect(page.getByRole("button", { name: "Redo", exact: true })).toBeDisabled();
    expect(problems).toEqual([]);
  });

  test("saves the film as MP4 with the photos in it", async ({ page }) => {
    test.setTimeout(150_000);
    const problems = watch(page);
    await editor(page);
    await page.getByRole("spinbutton", { name: "Duration" }).fill("4");
    await page.getByRole("combobox", { name: "Size" }).selectOption("720p");
    await expect(page.getByText("1,280 × 720 pixels")).toBeVisible();
    const { name, bytes } = await saved(page, async () => {
      await main(page).click();
      await expect(page.getByRole("progressbar", { name: "Saving the video" })).toBeVisible();
      await shoot(page, "app-saving");
    });
    expect(name).toBe("The ridge loop.mp4");
    expect(bytes.subarray(4, 8).toString("latin1")).toBe("ftyp");
    // The index comes before the pictures, so the film starts at once wherever it is uploaded.
    expect(bytes.indexOf("moov")).toBeLessThan(bytes.indexOf("mdat"));
    expect(bytes.includes("avc1")).toBe(true);
    const film = await watchFilm(page, bytes, "video/mp4", [0.4, 3, 6, 11]);
    expect([film.width, film.height]).toEqual([1280, 720]);
    // Four seconds of walking and three photos of 2.4 seconds each.
    expect(film.duration).toBeCloseTo(11.2, 1);
    expect(new Set(film.seen.map(({ sum }) => sum)).size).toBe(4);
    for (const { red } of film.seen) expect(red).toBeGreaterThan(10);
    // The marker is back where it was, and the work goes on.
    await expect(main(page)).toBeEnabled();
    await expect(ridge(page)).toHaveAttribute("aria-valuenow", "36");
    expect(problems).toEqual([]);
  });

  test("saves a tall film as WebM, and stops when asked to", async ({ page }) => {
    test.setTimeout(150_000);
    await editor(page);
    await page.getByRole("radio", { name: "9:16, for phones" }).check();
    await tab(page, "Photos").click();
    for (let left = 3; left > 0; left -= 1) await page.getByRole("button", { name: /^Remove the photo/ }).first().click();
    await expect(page.getByText("Bring back the photos of the sample")).toBeVisible();
    await page.getByRole("combobox", { name: "Format" }).selectOption("webm");
    await page.getByRole("combobox", { name: "Size" }).selectOption("4K");
    await main(page).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(main(page)).toBeEnabled({ timeout: 20_000 });
    await page.getByRole("combobox", { name: "Size" }).selectOption("720p");
    await page.getByRole("spinbutton", { name: "Duration" }).fill("3");
    const { name, bytes } = await saved(page, () => main(page).click());
    expect(name).toBe("The ridge loop.webm");
    expect([...bytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    const film = await watchFilm(page, bytes, "video/webm", [0.3, 1.5, 2.9]);
    expect([film.width, film.height]).toEqual([720, 1280]);
    expect(film.duration).toBeCloseTo(3, 1);
    expect(new Set(film.seen.map(({ sum }) => sum)).size).toBe(3);
  });

  test("records the video while it plays, where the browser has no encoder of its own", async ({ page }) => {
    test.setTimeout(100_000);
    await page.addInitScript(() => Reflect.deleteProperty(window, "VideoEncoder"));
    await editor(page);
    await expect(page.getByText("This browser records the video while it plays, so it takes as long as the video. Keep the tab visible.")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Format" })).toBeDisabled();
    await tab(page, "Photos").click();
    for (let left = 3; left > 0; left -= 1) await page.getByRole("button", { name: /^Remove the photo/ }).first().click();
    await page.getByRole("combobox", { name: "Size" }).selectOption("720p");
    await page.getByRole("spinbutton", { name: "Duration" }).fill("3");
    const { name, bytes } = await saved(page, () => main(page).click());
    expect(name).toMatch(/^The ridge loop\.(mp4|webm)$/);
    const film = await page.evaluate(
      async ({ data, kind }) => {
        const video = document.createElement("video");
        video.muted = true;
        video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (sign) => sign.charCodeAt(0))], { type: kind }));
        await new Promise((done, fail) => {
          video.onloadeddata = done;
          video.onerror = () => fail(new Error(video.error?.message ?? "The film does not play"));
        });
        // A recorded file does not say how long it is. A jump far beyond its end finds out.
        await new Promise((done) => {
          video.onseeked = done;
          video.currentTime = 1e6;
        });
        const { videoWidth: width, videoHeight: height, currentTime: seconds } = video;
        URL.revokeObjectURL(video.src);
        return { width, height, seconds };
      },
      { data: bytes.toString("base64"), kind: `video/${name.split(".").pop()}` },
    );
    expect(film).toMatchObject({ width: 1280, height: 720 });
    expect(film.seconds).toBeGreaterThan(2.5);
    expect(film.seconds).toBeLessThan(4.5);
  });

  test("saves a picture of the film, and the poster as PNG and as SVG", async ({ page }) => {
    test.setTimeout(100_000);
    const problems = watch(page);
    await editor(page);
    const frame = await saved(page, () => page.getByRole("button", { name: "Save frame as PNG" }).click());
    expect(frame.name).toBe("The ridge loop.png");
    expect([frame.bytes.readUInt32BE(16), frame.bytes.readUInt32BE(20)]).toEqual([1920, 1080]);
    await page.getByRole("radio", { name: "Poster" }).check();
    await expect(main(page, "Save poster")).toBeEnabled();
    await expect(ridge(page)).toHaveCount(0);
    await settle(page, 900);
    await shoot(page, "app-poster");
    await tab(page, "Text").click();
    await page.getByRole("textbox", { name: "Title" }).fill("Up <b>&</b> down");
    const poster = await saved(page, () => main(page, "Save poster").click());
    expect([poster.bytes.readUInt32BE(16), poster.bytes.readUInt32BE(20)]).toEqual([2480, 3508]);
    await page.getByRole("radio", { name: "SVG" }).check();
    const drawing = await saved(page, () => page.keyboard.press("ControlOrMeta+s"));
    const text = drawing.bytes.toString("utf8");
    expect(drawing.name).toMatch(/\.svg$/);
    expect(text).toContain("Up &lt;b&gt;&amp;&lt;/b&gt; down");
    expect(text).toContain("16.6");
    expect(text).not.toContain("NaN");
    // The photos travel inside the file. A link to them would lead nowhere on another computer.
    expect(text.match(/<image href="data:image\/jpeg;base64,/g)).toHaveLength(3);
    // It opens as a picture, and has the shape of the paper.
    const shape = await page.evaluate(async (source) => {
      const image = new Image();
      image.src = URL.createObjectURL(new Blob([source], { type: "image/svg+xml" }));
      await image.decode();
      image.style.cssText = "position:fixed;inset:0;height:100%;margin:auto;z-index:2147483647";
      document.body.append(image);
      return image.naturalWidth / image.naturalHeight;
    }, text);
    expect(shape).toBeCloseTo(1 / Math.SQRT2, 2);
    await shoot(page, "app-poster-svg");
    expect(problems).toEqual([]);
  });

  test("keeps the start and the finish out of every file", async ({ page }) => {
    await editor(page);
    const walk = hill();
    await open(page, gpx(walk));
    await expect(page.getByText("over-the-hill.gpx is open.")).toBeVisible();
    await rested(page);
    const inside = await saved(page, () => page.getByRole("button", { name: "Save route as GPX" }).click());
    const kept = pointsOf(inside.bytes.toString("utf8"));
    expect(kept.length).toBeGreaterThan(300);
    for (const end of [walk[0], walk[walk.length - 1]]) expect(Math.min(...kept.map((spot) => metresBetween(spot, end)))).toBeGreaterThan(195);
    expect(Math.max(...kept.map((spot) => Math.min(metresBetween(spot, walk[0]), metresBetween(spot, walk[walk.length - 1]))))).toBeGreaterThan(2000);
    // A larger circle, then none at all: said clearly, and only until the next file.
    const within = page.getByRole("spinbutton", { name: "Hidden within" });
    await within.fill("900");
    await expect(page.getByRole("button", { name: "900 m around start and finish hidden" })).toBeVisible();
    // Undo reaches the number that was just typed, and leaving the field does not bring it back.
    await within.press("ControlOrMeta+z");
    await expect(within).toHaveValue("200");
    await within.press("Tab");
    await expect(within).toHaveValue("200");
    await expect(page.getByRole("button", { name: "200 m around start and finish hidden" })).toBeVisible();
    await within.fill("900");
    await expect(page.getByRole("button", { name: "900 m around start and finish hidden" })).toBeVisible();
    await page.getByRole("checkbox", { name: "Hide where the route begins and ends" }).uncheck();
    await expect(page.getByText("Everybody who sees the video can see where this route begins and ends.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start and finish are visible" })).toBeVisible();
    const outside = await saved(page, () => page.getByRole("button", { name: "Save route as GPX" }).click());
    expect(pointsOf(outside.bytes.toString("utf8"))).toHaveLength(walk.length);
    await open(page, gpx(hill(300), "Again", "again.gpx"));
    await expect(page.getByText("again.gpx is open.")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Hide where the route begins and ends" })).toBeChecked();
    // Circles that swallow the whole route leave nothing to show, and say so.
    await within.fill("2000");
    const short = hill().slice(0, 40);
    await open(page, gpx(short, "Short", "short.gpx"));
    await expect(page.getByRole("heading", { name: "Nothing left to show" })).toBeVisible();
    await shoot(page, "app-nothing-left");
    await expect(main(page)).toBeDisabled();
    const halve = page.getByRole("button", { name: "Halve the circles" });
    while (await halve.isVisible()) await halve.click();
    await expect(main(page)).toBeEnabled({ timeout: 15_000 });
    await expect(page.getByRole("checkbox", { name: "Hide where the route begins and ends" })).toBeChecked();
  });

  test("puts photos where they were taken", async ({ page }) => {
    const problems = watch(page);
    await editor(page);
    const walk = hill();
    await open(page, gpx(walk));
    await rested(page);
    await tab(page, "Photos").click();
    const there = walk[160];
    const files = [
      await photo(page, "position.jpg", "#7a5c3e", { lat: there.lat, lon: there.lon }),
      await photo(page, "time.jpg", "#3e7a5c", { taken: "2026:05:01 10:50:00", zone: "+02:00" }),
      await photo(page, "unknown.jpg", "#5c3e7a"),
    ];
    await choose(page, page.getByRole("button", { name: "Add photos" }), ...files);
    const list = page.getByRole("tabpanel").getByRole("listitem");
    await expect(list).toHaveCount(3);
    await expect(list.nth(0)).toContainText("Placed by its position");
    await expect(list.nth(1)).toContainText("Placed by its time");
    await expect(list.nth(2)).toContainText("Placed by hand");
    await expect(page.getByText("Nothing in the file says where it was taken.")).toBeVisible();
    // The first one was taken after 40 % of the way, the second one after 50 minutes of 66.
    const places = await list.getByRole("spinbutton").evaluateAll((fields: HTMLInputElement[]) => fields.map((field) => Number(field.value)));
    const whole = metresBetween(walk[0], walk[399]) / 1000;
    expect(places[0] / whole).toBeGreaterThan(0.33);
    expect(places[0] / whole).toBeLessThan(0.47);
    expect((50 * 60) / ((walk[399].time ?? 0) - setOut)).toBeGreaterThan(0.7);
    expect(places[1]).toBeGreaterThan(places[0] + 2);
    await list.nth(0).getByRole("textbox", { name: "Caption" }).fill("Wet feet");
    await settle(page, 700);
    await shoot(page, "app-photos");
    // Moved along the profile with the keys, and thrown away with Undo at hand.
    const post = page.getByRole("button", { name: /^Photo Wet feet at/ });
    await post.focus();
    await page.keyboard.press("Shift+ArrowRight");
    await expect(list.nth(0)).toContainText("Placed by hand");
    // Dragged with the mouse it goes as far as the pointer, wherever that took hold of it. A click that shakes moves nothing.
    const kilometres = async () => Number(await list.nth(0).getByRole("spinbutton").inputValue());
    const [rail, grip, from] = [await page.locator(".posts").boundingBox(), await post.boundingBox(), await kilometres()];
    if (!rail || !grip) throw new Error("No photo on the profile");
    await page.mouse.move(grip.x + 5, grip.y + 8);
    await page.mouse.down();
    await page.mouse.move(grip.x + 8, grip.y + 9);
    await page.mouse.up();
    expect(await kilometres()).toBe(from);
    await page.mouse.down();
    await page.mouse.move(grip.x - 92, grip.y + 8, { steps: 6 });
    await page.mouse.up();
    const went = (from - (await kilometres())) / ((100 / rail.width) * whole);
    expect(went).toBeGreaterThan(0.8);
    expect(went).toBeLessThan(1.2);
    const place = await placeOf(page);
    await page.getByRole("button", { name: "Remove the photo Wet feet" }).click();
    await expect(list).toHaveCount(2);
    expect(await placeOf(page)).toBe(place);
    // The photo comes back, and what was changed in the meantime stays.
    const length = page.getByRole("spinbutton", { name: "Duration" });
    await length.fill("12");
    await page.locator(".k-toast").getByRole("button", { name: "Undo" }).click();
    await expect(list).toHaveCount(3);
    await expect(list.nth(0).getByRole("textbox", { name: "Caption" })).toHaveValue("Wet feet");
    await expect(length).toHaveValue("12");
    // And tomorrow all of it is still there: the pictures themselves, their words and their places.
    const held = () => list.getByRole("spinbutton").evaluateAll((fields: HTMLInputElement[]) => fields.map((field) => field.value));
    const before = await held();
    await expect(page.getByText("Kept in this browser")).toBeVisible();
    await page.reload();
    await rested(page);
    await expect(page.getByText(/^With 3 photos it runs for/)).toBeVisible();
    await tab(page, "Photos").click();
    await expect(list).toHaveCount(3);
    await expect(list.nth(0).getByRole("textbox", { name: "Caption" })).toHaveValue("Wet feet");
    expect(await held()).toEqual(before);
    const colours = await list.locator("canvas").evaluateAll((all: HTMLCanvasElement[]) => all.map((one) => [...(one.getContext("2d")?.getImageData(one.width / 2, Math.round(one.height * 0.92), 1, 1).data ?? [])].slice(0, 3)));
    for (const [index, wanted] of [[0x7a, 0x5c, 0x3e], [0x3e, 0x7a, 0x5c], [0x5c, 0x3e, 0x7a]].entries()) {
      for (const [channel, value] of wanted.entries()) expect(Math.abs(colours[index][channel] - value)).toBeLessThan(14);
    }
    expect(problems).toEqual([]);
  });

  test("lets two tracks race", async ({ page }) => {
    await editor(page);
    await tab(page, "Race").click();
    await page.getByRole("button", { name: "Race the shepherd’s dog" }).click();
    await expect(page.getByRole("table").getByRole("row")).toHaveCount(3);
    await expect(page.getByRole("tabpanel")).toContainText(/Ahead at the finish: .+, by \d+:\d\d(:\d\d)?\./);
    await settle(page, 900);
    await shoot(page, "app-race");
    // The poster lists both of them with their times, here on a map that is read in feet.
    await tab(page, "Route").click();
    await page.getByRole("radio", { name: "mi / ft" }).check();
    await page.getByRole("radio", { name: "Poster" }).check();
    await settle(page, 1200);
    await shoot(page, "app-race-poster");
    await page.getByRole("radio", { name: "km / m" }).check();
    await page.getByRole("radio", { name: "Video" }).check();
    await tab(page, "Race").click();
    await page.getByRole("button", { name: "Stop the race" }).click();
    await open(page, gpx(hill()));
    await rested(page);
    await tab(page, "Race").click();
    await choose(page, page.getByRole("button", { name: "Open a second track" }), gpx(hill(400, { slower: 1.25 }), "Last year", "last-year.gpx"));
    await expect(page.getByRole("textbox", { name: "Name of the second track" })).toHaveValue("Last year");
    // Four hundred points, ten seconds apart, and a quarter longer.
    await expect(page.getByRole("tabpanel")).toContainText(/Ahead at the finish: You, by 1[45]:\d\d\./);
    await choose(page, page.getByRole("button", { name: "Open another" }), gpx(hill().map((spot) => ({ ...spot, lat: spot.lat - 12 })), "Elsewhere", "elsewhere.gpx"));
    await expect(page.getByText("The second track is far away from the first. A race needs two tracks of the same place.")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Name of the second track" })).toHaveValue("Last year");
  });

  test("explains files it cannot use, and keeps the work", async ({ page }) => {
    const problems = watch(page);
    await editor(page);
    await open(page, gpx(hill()));
    await rested(page);
    const named = (name: string, content: string): Sample => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(content) });
    const wrong: [Sample, RegExp][] = [
      [named("empty.gpx", ""), /This file is empty\./],
      [named("letter.gpx", "Dear diary, today I walked very far."), /Choose a GPX, TCX, KML, GeoJSON or FIT file/],
      [named("broken.gpx", '<?xml version="1.0"?><gpx><trk><trkseg><trkpt lat="1" lon="2">'), /No route was found in this file/],
      [named("bomb.gpx", '<?xml version="1.0"?><!DOCTYPE gpx [<!ENTITY a "aaaa">]><gpx><trk><name>&a;</name></trk></gpx>'), /Could not read this XML file/],
      [named("numbers.geojson", '{"type":"LineString","coordinates":[[1e9,2],[3,4]]}'), /coordinates/],
      [gpx([hill()[0]], "One", "one-point.gpx"), /No route was found in this file/],
      [gpx([hill()[0], hill()[0], hill()[0]], "Still", "standing-still.gpx"), /no measurable distance/],
    ];
    for (const [file, message] of wrong) {
      await open(page, file);
      const toast = page.locator(".k-toast").filter({ hasText: file.name });
      await expect(toast).toContainText(message);
      await expect(toast).not.toContainText(/undefined|\[object|TypeError|SyntaxError/);
      await expect(page.locator(".bar-name strong")).toHaveText("over-the-hill");
    }
    await shoot(page, "app-wrong-file");
    await expect(main(page)).toBeEnabled();
    expect(problems).toEqual([]);
  });

  test("opens the archive of a watch, and lets people choose a tour in it", async ({ page }) => {
    await editor(page);
    await open(page, zip("export.zip", [gpx(hill(), "", "morning.gpx"), gpx(hill(300, { start: setOut + 86_400 }), "Evening round", "evening.gpx")]));
    await expect(page.getByText("export.zip is open.")).toBeVisible();
    await rested(page);
    const tour = page.getByRole("combobox", { name: "Track", exact: true });
    await expect(tour.getByRole("option")).toHaveText([/^morning \(/, /^Evening round \(/]);
    await tour.selectOption({ index: 1 });
    await expect(page.getByRole("tabpanel")).toContainText("300");
    await tab(page, "Text").click();
    await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Evening round");
    await open(page, zip("holiday.zip", [{ name: "photo.txt", mimeType: "text/plain", buffer: Buffer.from("Wish you were here") }]));
    await expect(page.locator(".k-toast").filter({ hasText: "holiday.zip" })).toContainText("No route was found in this file.");
  });

  test("finds the work again after a reload", async ({ page }) => {
    await editor(page);
    await open(page, gpx(hill()));
    await rested(page);
    await tab(page, "Text").click();
    await page.getByRole("textbox", { name: "Title" }).fill("Before breakfast");
    await page.getByRole("radio", { name: "1:1, square" }).check();
    await page.getByRole("combobox", { name: "Size" }).selectOption("1440p");
    // It says so only once it is true.
    await expect(page.getByText("Kept in this browser")).toBeVisible();
    await noteOpenings(page);
    await page.reload();
    await rested(page);
    await expect(page.locator(".bar-name strong")).toHaveText("over-the-hill");
    // Not even for a moment the sample, another shape, or a picture without a size.
    expect(await openings(page)).toEqual(["over-the-hill 1.00"]);
    await expect(page.getByRole("radio", { name: "1:1, square" })).toBeChecked();
    await expect(page.getByRole("combobox", { name: "Size" })).toHaveValue("1440p");
    await tab(page, "Text").click();
    await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Before breakfast");
    // The sample from the home page comes on top of it, not instead of it.
    await page.goto("/");
    await settle(page);
    await page.getByRole("button", { name: "Open this route in the editor" }).click();
    await expect(page.locator(".bar-name strong")).toHaveText("Sample trail", { timeout: 20_000 });
    // The list only grows: had the other work been seen first, it would stay in it.
    await expect.poll(async () => (await openings(page)).map((one) => one.replace(/ \S+$/, ""))).toEqual(["Sample trail"]);
    await page.getByRole("button", { name: "Back to it" }).click();
    await expect(page.locator(".bar-name strong")).toHaveText("over-the-hill");
  });

  test("keeps the work of a second tab apart, and offers it", async ({ page, context }) => {
    const problems = watch(page);
    const title = (one: Page) => one.getByRole("textbox", { name: "Title" });
    const other = await context.newPage();
    for (const one of [page, other]) {
      await editor(one);
      await tab(one, "Text").click();
    }
    for (const [one, text] of [
      [page, "The first tab"],
      [other, "The second tab"],
    ] as const) {
      await title(one).fill(text);
      await expect(one.getByText("Kept in this browser")).toBeVisible();
    }
    await page.reload();
    await rested(page);
    await tab(page, "Text").click();
    await expect(title(page)).toHaveValue("The second tab");
    await expect(page.getByText("With 3 photos it runs for 0:27.")).toBeVisible();
    await shoot(page, "app-two-tabs");
    await page.getByRole("button", { name: "Show the other one" }).click();
    await expect(title(page)).toHaveValue("The first tab");
    await rested(page);
    await page.getByRole("button", { name: "Switch back" }).click();
    await expect(title(page)).toHaveValue("The second tab");
    expect(problems).toEqual([]);
  });

  test("works without the storage of the browser, and says that it keeps nothing", async ({ page }) => {
    const problems = watch(page);
    await silence(page);
    await page.goto("/editor/");
    const begin = Date.now();
    await open(page, gpx(hill()));
    await expect(page.getByText("over-the-hill.gpx is open.")).toBeVisible();
    expect(Date.now() - begin).toBeLessThan(9000);
    await rested(page);
    await expect(page.locator(".bar-name strong")).toHaveText("over-the-hill");
    const warning = "This browser keeps nothing. Save before you leave.";
    await expect(page.locator(".bar-name small")).toHaveText(warning);
    // The bar may be too narrow for all of it. The message is not, and it stays.
    await expect(page.locator(".k-toast", { hasText: warning })).toBeVisible();
    await shoot(page, "app-silent-storage");
    await tab(page, "Text").click();
    await page.getByRole("textbox", { name: "Title" }).fill("Kept by nobody");
    const { name } = await saved(page, () => page.getByRole("button", { name: "Save frame as PNG" }).click());
    expect(name).toBe("Kept by nobody.png");
    expect(problems).toEqual([]);
  });

  test("can be used with the keyboard alone", async ({ page }) => {
    await editor(page);
    await ridge(page).focus();
    await page.keyboard.press("ArrowRight");
    await expect(ridge(page)).toHaveAttribute("aria-valuenow", "37");
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
    await expect.poll(() => placeOf(page)).toBeGreaterThan(37);
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
    await tab(page, "Route").focus();
    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "Map")).toBeFocused();
    await expect(page.getByRole("radiogroup", { name: "Map colours" })).toBeVisible();
    await page.keyboard.press("End");
    await expect(page.getByRole("heading", { name: "Two tracks, one start" })).toBeVisible();
    // Without the focus on anything, the arrows walk and F lays the map flat.
    await page.locator("body").evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const before = await placeOf(page);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => placeOf(page)).toBe(before - 1);
    await page.keyboard.press("f");
    await tab(page, "Map").click();
    await expect(page.getByRole("radio", { name: "Flat" })).toBeChecked();
    await settle(page, 700);
    await shoot(page, "app-flat");
  });

  test("stays awake while it reads a very long recording", async ({ page }) => {
    test.setTimeout(120_000);
    await editor(page);
    await page.evaluate(() => {
      const book = window as unknown as { pauses: [long: number, after: number][] };
      book.pauses = [];
      let last = performance.now();
      let chosen = last;
      const beat = () => {
        const now = performance.now();
        book.pauses.push([Math.round(now - last), Math.round(last - chosen)]);
        last = now;
        setTimeout(beat, 20);
      };
      beat();
      // What the test itself needs to hand twelve megabytes to the page is not the work of the app.
      addEventListener(
        "change",
        () => {
          book.pauses = [];
          last = performance.now();
          chosen = last;
        },
        { capture: true, once: true },
      );
    });
    await open(page, gpx(hill(120_000).map(({ lat, lon, ele }, index) => ({ lat, lon, ele, time: setOut + index }))));
    await expect(page.getByText("over-the-hill.gpx is open.")).toBeVisible({ timeout: 60_000 });
    await expect(main(page)).toBeEnabled({ timeout: 30_000 });
    const pauses = await page.evaluate(() => (window as unknown as { pauses: [number, number][] }).pauses);
    pauses.sort(([one], [other]) => other - one);
    console.log(`Longest pauses with 120,000 points: ${pauses.slice(0, 6).map(([long, after]) => `${long} ms at ${after}`).join(", ")}`);
    expect(pauses.length).toBeGreaterThan(5);
    expect(pauses[0][0]).toBeLessThan(2500);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("opens, edits, undoes and saves", async ({ page }) => {
    test.setTimeout(120_000);
    const problems = watch(page);
    await editor(page);
    await shoot(page, "app-phone-route");
    await expect(page.getByRole("radio", { name: "4:5, for feeds" })).toBeChecked();
    for (const [name, shot] of [
      ["Map", "map"],
      ["Text", "text"],
      ["Photos", "photos"],
      ["Race", "race"],
    ]) {
      await tab(page, name).tap();
      // Whoever picks a tab sees its settings, and still sees the picture they change.
      await expect.poll(() => page.evaluate(() => (document.querySelector("#panel") as HTMLElement).getBoundingClientRect().top < innerHeight - 260)).toBe(true);
      await page.waitForTimeout(500);
      const [shown, settings] = await page.evaluate(() => [".stage-picture", "#panel"].map((one) => (document.querySelector(one) as HTMLElement).getBoundingClientRect().toJSON()));
      expect(shown.top).toBeGreaterThanOrEqual(0);
      expect(settings.top).toBeGreaterThanOrEqual(shown.bottom);
      await shoot(page, `app-phone-${shot}`);
      expect(await overflow(page)).toEqual([]);
    }
    await tab(page, "Text").tap();
    await page.getByRole("textbox", { name: "Title" }).fill("On the train home");
    await page.getByRole("button", { name: "Undo", exact: true }).tap();
    await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("The ridge loop");
    // The profile lies between the picture and the settings.
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    const box = await ridge(page).boundingBox();
    if (!box) throw new Error("No ridge");
    await page.touchscreen.tap(box.x + box.width * 0.7, box.y + box.height * 0.8);
    await expect(ridge(page)).toHaveAttribute("aria-valuenow", "70");
    // Length, size and format unfold above the button that saves.
    await expect(page.getByRole("combobox", { name: "Size" })).toBeHidden();
    await page.locator(".export-summary").tap();
    await page.getByRole("combobox", { name: "Size" }).selectOption("720p");
    await page.waitForTimeout(250);
    await shoot(page, "app-phone-export");
    const frame = await saved(page, () => page.getByRole("button", { name: "Save frame as PNG" }).tap());
    expect([frame.bytes.readUInt32BE(16), frame.bytes.readUInt32BE(20)]).toEqual([720, 900]);
    await open(page, gpx(hill()));
    await expect(page.getByText("over-the-hill.gpx is open.")).toBeVisible({ timeout: 20_000 });
    await rested(page);
    await shoot(page, "app-phone-own");
    expect(problems).toEqual([]);
  });

  test("leaves the picture in sight when there are two messages", async ({ page }) => {
    await editor(page);
    const photos = [await photo(page, "one.jpg", "#7a5c3e"), await photo(page, "two.jpg", "#3e7a5c"), await photo(page, "three.jpg", "#5c3e7a")];
    await open(page, gpx(hill()));
    await expect(page.getByText("over-the-hill.gpx is open.")).toBeVisible();
    await tab(page, "Photos").tap();
    await choose(page, page.getByRole("button", { name: "Add photos" }), ...photos);
    // Three photos without a place are one message, and the older one is cut to its first sentence.
    const messages = page.locator(".k-toast");
    await expect(messages).toHaveCount(2);
    await expect(messages.last()).toContainText("3 photos do not say where they were taken.");
    await expect(messages.last()).toContainText("They stand where the marker was.");
    await expect(messages.first().getByText("Everything within")).toBeHidden();
    await settle(page, 600);
    await shoot(page, "app-phone-messages");
    const [shown, first, last] = await page.evaluate(() => [".stage-picture", ".k-toast:first-child", ".k-toast:last-child"].map((one) => (document.querySelector(one) as HTMLElement).getBoundingClientRect().toJSON()));
    const covered = Math.max(0, shown.bottom - Math.min(first.top, last.top)) / shown.height;
    console.log(`Two messages are ${Math.round(last.bottom - first.top)} px high and cover ${Math.round(covered * 100)} % of the picture`);
    expect(covered).toBeLessThan(0.2);
  });
});

test.describe("the other pages", () => {
  test("show what is kept in this browser, clear it, and bring it back", async ({ page }) => {
    const problems = watch(page);
    const nothing = page.getByText("At the moment, no work is kept in this browser.");
    await page.goto("/privacy/");
    await expect(nothing).toBeVisible();
    await editor(page);
    await open(page, gpx(hill()));
    await rested(page);
    // It says so only once it is true.
    await expect(page.getByText("Kept in this browser")).toBeVisible();
    await page.goto("/privacy/");
    const work = page.locator(".kept-here strong");
    await expect(work).toHaveText("over-the-hill");
    await settle(page);
    await shoot(page, "app-privacy-kept");
    await page.getByRole("button", { name: "Clear saved work" }).click();
    await expect(nothing).toBeVisible();
    await page.locator(".k-toast").getByRole("button", { name: "Undo" }).click();
    await expect(work).toHaveText("over-the-hill");
    await page.getByRole("button", { name: "Clear saved work" }).click();
    await expect(nothing).toBeVisible();
    await editor(page);
    await expect(page.locator(".bar-name strong")).toHaveText("Sample trail");
    expect(problems).toEqual([]);
  });

  test("clear the work of every tab, and bring back all of it", async ({ page, context }) => {
    const title = (one: Page) => one.getByRole("textbox", { name: "Title" });
    const other = await context.newPage();
    for (const one of [page, other]) {
      await editor(one);
      await tab(one, "Text").click();
    }
    for (const [one, text] of [
      [page, "The first tab"],
      [other, "The second tab"],
    ] as const) {
      await title(one).fill(text);
      await expect(one.getByText("Kept in this browser")).toBeVisible();
    }
    await other.close();
    await page.goto("/privacy/");
    await page.getByRole("button", { name: "Clear saved work" }).click();
    await expect(page.getByText("At the moment, no work is kept in this browser.")).toBeVisible();
    expect(await held(page)).toEqual([]);
    await page.locator(".k-toast").getByRole("button", { name: "Undo" }).click();
    await expect(page.locator(".kept-here strong")).toHaveText("Sample trail");
    expect(await held(page)).toEqual(["routereel-work", "routereel-work~other"]);
    await editor(page);
    await tab(page, "Text").click();
    await expect(title(page)).toHaveValue("The second tab");
    await page.getByRole("button", { name: "Show the other one" }).click();
    await expect(title(page)).toHaveValue("The first tab");
  });

  test("guess other mountains around the same heights", async ({ page }) => {
    await page.goto("/guide/");
    const map = page.getByRole("img", { name: /^The same route on a relief map/ });
    await map.scrollIntoViewIfNeeded();
    await settle(page, 2500);
    const first = await pixels(map);
    await shoot(page, "app-guide-guess");
    await page.getByRole("button", { name: "Guess again" }).click();
    await expect.poll(() => pixels(map)).not.toBe(first);
    await expect(page.locator(".pairs kbd").first()).toBeVisible();
  });

  test("turn people round who went the wrong way", async ({ page }) => {
    const response = await page.goto("/shortcut/through-the-bog/");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This path is not on the map");
    await settle(page);
    await shoot(page, "app-wrong-way");
    await page.getByRole("link", { name: "Back to the start" }).click();
    await expect(page).toHaveURL(/\.localhost:4173\/$/);
  });
});

test.describe("the look of it", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`shows every panel (${scheme})`, async ({ page }) => {
      test.setTimeout(100_000);
      await page.emulateMedia({ colorScheme: scheme });
      await editor(page);
      await tab(page, "Map").click();
      await page.getByRole("radio", { name: "Slope" }).check();
      await settle(page, 700);
      await shoot(page, `app-map-${scheme}`);
      for (const name of ["Text", "Photos", "Race", "Route"]) {
        await tab(page, name).click();
        await settle(page, 300);
        await shoot(page, `app-${name.toLowerCase()}-${scheme}`);
        const { violations } = await new AxeBuilder({ page }).include(".editor").analyze();
        expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical").map(({ id, nodes }) => `${name}: ${id} ${nodes[0]?.target.join(" ")}`)).toEqual([]);
      }
      await page.getByRole("radio", { name: "Poster" }).check();
      await settle(page, 900);
      await shoot(page, `app-poster-${scheme}`);
    });
  }

  test("has its header in the order of all Loadout apps", async ({ page }) => {
    const order = () =>
      page.locator(".site-head").evaluate((head) =>
        [...head.querySelectorAll<HTMLElement>("a, button, select")]
          .filter((one) => one.checkVisibility())
          .sort((one, two) => one.getBoundingClientRect().left - two.getBoundingClientRect().left)
          .map((one) => one.getAttribute("aria-label") ?? one.textContent?.trim()),
      );
    await page.goto("/");
    await settle(page);
    expect(await order()).toEqual(["RouteReel", "Editor", "How it works", "FAQ", "Privacy", "Classic design", "Language", "Toggle theme", "All Loadout apps"]);
    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page);
    expect(await order()).toEqual(["RouteReel", "Language", "Toggle theme", "Menu", "All Loadout apps"]);
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    const rows = await page.getByRole("dialog", { name: "Menu" }).getByRole("link").evaluateAll((all) => all.map((one) => ({ name: one.textContent?.trim(), size: Number.parseFloat(getComputedStyle(one).fontSize) })));
    expect(rows.map(({ name }) => name)).toEqual(["Home", "Editor", "How it works", "FAQ", "Privacy", "Classic design"]);
    for (const { size } of rows) expect(size).toBeGreaterThanOrEqual(14.5);
    await shoot(page, "app-menu");
  });

  test("fits into every window between a phone and a desk", async ({ page }) => {
    await editor(page);
    for (const [width, height] of [[1024, 768], [920, 700], [700, 900], [320, 640], [740, 360]]) {
      await page.setViewportSize({ width, height });
      await settle(page, 500);
      await shoot(page, `app-${width}`);
      expect(await overflow(page)).toEqual([]);
      // Nothing in the bar lies on top of its neighbour.
      const parts = await page.locator(".bar-open, .bar-name, .bar-make .cells, .bar-undo").evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()));
      expect(parts).toHaveLength(5);
      for (const [index, a] of parts.entries()) {
        for (const b of parts.slice(index + 1)) expect([width, a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1]).toEqual([width, true]);
      }
    }
    // On a phone that lies on its side, the whole picture finds room above the tabs.
    const [stage, tabs] = await page.evaluate(() => [".stage", ".side > .tabs"].map((one) => (document.querySelector(one) as HTMLElement).getBoundingClientRect().toJSON()));
    expect(stage.height).toBeLessThanOrEqual(tabs.top);
  });

  for (const lang of ["de", "ar", "ja"]) {
    test(`fits into ${lang}`, async ({ page }) => {
      await page.goto(`/editor/?lang=${lang}`);
      await expect(page.locator("html")).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");
      await settle(page, 4000);
      await shoot(page, `app-${lang}`);
      expect(await overflow(page)).toEqual([]);
      await page.setViewportSize({ width: 390, height: 844 });
      await settle(page, 600);
      await shoot(page, `app-${lang}-phone`);
      expect(await overflow(page)).toEqual([]);
    });
  }
});
