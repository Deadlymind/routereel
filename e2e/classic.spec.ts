// The classic design keeps nothing of what people make in it, the new one keeps all of it. So the work of the new design
// has to wait unchanged, whatever somebody does in the classic one. Runs with both designs behind the real web server.
import { expect, type Page, test } from "@playwright/test";
import { button, listen, open, press, shows, stored } from "./both/steps";
import { choose, rested, tab } from "./editor";
import { gpx, hill, photo, setOut } from "./files";
import type { Sample } from "./samples";

/** The work of the new design as this browser keeps it, letter by letter: every point of the route, and photos with their type and size. */
const draft = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((done, fail) => {
        const request = indexedDB.open("loadout");
        request.onerror = () => fail(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const work = db.transaction("drafts").objectStore("drafts").get("routereel-work");
          work.onerror = () => fail(work.error);
          work.onsuccess = () => {
            db.close();
            done(JSON.stringify(work.result ?? null, (_, value) => (value instanceof Blob ? `${value.type} ${value.size}` : ArrayBuffer.isView(value) ? Array.from(value as Float64Array) : value)));
          };
        };
      }),
  );
/** The work without the moment at which it was put aside. */
const workIn = (text: string) => JSON.parse(text).value;
const file = async (page: Page, sample: Sample) => choose(page, page.getByRole("button", { name: "Open GPS file" }).first(), sample);
const shoot = (page: Page, name: string) => page.screenshot({ path: `../.shots/classic-${name}.jpg`, type: "jpeg", quality: 82 });

test("work in the new design waits unchanged while somebody uses the classic one", async ({ page, context }) => {
  const faults = listen(page);
  const mine = (one: Page) => one.locator(".bar-name strong");
  const title = (one: Page) => one.getByRole("textbox", { name: "Title" });

  // Made in the new design: a route, a title, other colours and a photo.
  await open(page, "/editor/", "new");
  await rested(page);
  await file(page, gpx(hill()));
  await expect(mine(page)).toHaveText("over-the-hill");
  await rested(page);
  await tab(page, "Text").click();
  await title(page).fill("Before breakfast");
  await tab(page, "Map").click();
  await page.getByRole("radio", { name: "Night hike" }).check();
  await tab(page, "Photos").click();
  await choose(page, page.getByRole("button", { name: "Add photos" }), await photo(page, "view.jpg", "#7a5c3e", { lat: hill()[160].lat, lon: hill()[160].lon }));
  await expect(page.getByRole("tabpanel").getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText("Kept in this browser")).toBeVisible();
  await shoot(page, "1-made");
  const first = await draft(page);
  expect(workIn(first).project).toMatchObject({ name: "over-the-hill", title: "Before breakfast", look: { sheet: "Night hike" } });
  expect(workIn(first).project.pictures).toHaveLength(1);

  // The button leads to the classic design in the same window. Another route is opened and changed there.
  await press(page, "new");
  await expect(page).toHaveURL((address) => address.pathname === "/editor/" && !address.searchParams.has("look"));
  await file(page, gpx(hill(200, { slower: 2 }), "Only today", "only-today.gpx"));
  const theirs = page.locator(".cut-timeline strong");
  await expect(theirs).toHaveText("only-today.gpx");
  await page.getByLabel("Title", { exact: true }).fill("Not for keeps");
  await page.getByLabel("Reverse direction").check();
  await page.waitForTimeout(1200);
  await shoot(page, "2-classic");
  expect(await stored(page), "the classic design keeps nothing").toEqual({});
  expect(await draft(page), "nor does it touch the work of the new one").toBe(first);

  // Its open route would be lost, so the button opens the new design beside it.
  const opened = context.waitForEvent("page");
  await button(page, "classic").filter({ visible: true }).first().click();
  const beside = await opened;
  const others = listen(beside);
  await shows(beside, "new");
  await rested(beside);
  await expect(mine(beside)).toHaveText("over-the-hill");
  await tab(beside, "Text").click();
  await expect(title(beside)).toHaveValue("Before breakfast");
  await tab(beside, "Photos").click();
  await expect(beside.getByRole("tabpanel").getByRole("listitem")).toHaveCount(1);
  await beside.waitForTimeout(1200);
  await shoot(beside, "3-back");
  expect(workIn(await draft(beside))).toEqual(workIn(first));
  await expect(theirs).toHaveText("only-today.gpx");
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Not for keeps");

  // Only the button that promises it deletes the work, and what it deletes comes back whole.
  const second = await draft(beside);
  await beside.goto("/privacy/");
  await shows(beside, "new");
  await beside.getByRole("button", { name: "Clear saved work" }).click();
  await expect(beside.getByText("At the moment, no work is kept in this browser.")).toBeVisible();
  expect(await draft(beside)).toBe("null");
  expect(await stored(beside)).toEqual({});
  await beside.locator(".k-toast").getByRole("button", { name: "Undo" }).click();
  await expect(beside.locator(".kept-here strong")).toHaveText("over-the-hill");
  expect(await draft(beside)).toBe(second);
  await expect(theirs).toHaveText("only-today.gpx");
  expect([...faults, ...others]).toEqual([]);
});

test("both designs find the same length and the same heights in a recording", async ({ page }) => {
  const faults = listen(page);
  const walk = gpx(hill());
  const numbers = (texts: string[]) => texts.map((one) => Number(one.replace(/[^\d.]/g, "")));

  await open(page, "/editor/", "classic");
  await file(page, walk);
  await expect(page.locator(".cut-timeline strong")).toHaveText("over-the-hill.gpx");
  const classic = await Promise.all(["Distance", "Ascent", "High point", "Track points"].map((name) => page.locator(`xpath=//span[text()="${name}"]/following-sibling::div`).innerText()));

  await open(page, "/editor/", "new");
  await rested(page);
  await file(page, walk);
  await expect(page.locator(".bar-name strong")).toHaveText("over-the-hill");
  // The classic design always shows and counts the whole way.
  await page.getByRole("checkbox", { name: "Hide where the route begins and ends" }).uncheck();
  await expect(page.locator(".facts dt").first()).toHaveText("Distance");
  const facts = async () => Promise.all(["Distance", "Ascent", "High point", "Track points"].map((name) => page.locator(".facts div").filter({ has: page.getByText(name, { exact: true }) }).locator("dd").innerText()));
  // Worked out by hand: 400 points north-east, up from 640 m to 1,160 m and down again.
  await expect.poll(async () => numbers(await facts())).toEqual([7.44, 520, 1160, 400]);
  expect(numbers(classic)).toEqual([7.44, 520, 1160, 400]);
  expect(faults).toEqual([]);
});

test("a height that wobbles is no climb in the classic design", async ({ page }) => {
  const faults = listen(page);
  // Ten kilometres along a lake. The device swings by a metre or two, which used to add up to more than a kilometre of climbing.
  const lake = Array.from({ length: 1000 }, (_, at) => ({ lat: 46.5, lon: 7.9 + at * 0.00013, ele: 500 + [0, 1.4, -0.6, 1.1, -1.2][at % 5], time: setOut + at * 8 }));
  await open(page, "/editor/", "classic");
  await file(page, gpx(lake, "Along the lake", "along-the-lake.gpx"));
  await expect(page.locator(".cut-timeline strong")).toHaveText("along-the-lake.gpx");
  await expect(page.locator('xpath=//span[text()="Ascent"]/following-sibling::div')).toHaveText(/^0\s?m$/);
  expect(faults).toEqual([]);
});
