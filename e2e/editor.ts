// Steps in the editor that several specs take.
import { readFile } from "node:fs/promises";
import { type Download, expect, type Locator, type Page } from "@playwright/test";
import type { Sample } from "./samples";

export const ridge = (page: Page) => page.getByRole("slider", { name: "Place on the route" });
export const placeOf = async (page: Page) => Number(await ridge(page).getAttribute("aria-valuenow"));
export const main = (page: Page, name: "Save video" | "Save poster" = "Save video") => page.getByRole("button", { name, exact: true });
export const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });

/** Opens the editor and waits until the land is there and the marker has come to rest. */
export async function editor(page: Page, address = "/editor/"): Promise<void> {
  await page.goto(address);
  await rested(page);
}
export async function rested(page: Page): Promise<void> {
  await expect(main(page)).toBeEnabled({ timeout: 20_000 });
  await expect(ridge(page)).toHaveAttribute("aria-valuenow", "36", { timeout: 20_000 });
}
export async function choose(page: Page, button: Locator, ...files: Sample[]): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button.click()]);
  await chooser.setFiles(files);
}
export const open = async (page: Page, file: Sample) => choose(page, page.getByRole("button", { name: "Open GPS file" }).first(), file);
/** Does something that saves a file, and reads that file. A film may take a while. */
export async function saved(page: Page, act: () => Promise<unknown>, patience = 100_000): Promise<{ name: string; bytes: Buffer }> {
  const [download] = (await Promise.all([page.waitForEvent("download", { timeout: patience }), act()])) as [Download, unknown];
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}
/** What a canvas shows, as a number that changes with every pixel. */
export const pixels = (canvas: Locator) =>
  canvas.evaluate((canvas: HTMLCanvasElement) => {
    const { data } = (canvas.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let at = 0; at < data.length; at += 4) sum = (sum * 31 + data[at] * 7 + data[at + 1] * 3 + data[at + 2]) % 1_000_000_007;
    return sum;
  });

/** The same for the picture on the stage, once the land is drawn in full and nothing moves any more. */
export async function stageAtRest(page: Page): Promise<number> {
  let last = -1;
  for (let calm = 0; calm < 4; ) {
    const now = await pixels(page.locator(".stage-picture"));
    calm = now === last ? calm + 1 : 0;
    last = now;
    await page.waitForTimeout(150);
  }
  return last;
}
