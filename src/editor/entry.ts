// How the home page hands something to the editor: through the storage of this
// browser, because a file cannot travel in an address.
import { readKey, removeKey, writeKey } from "@/kit";
import type { Output } from "./output";
import type { Project } from "./project";

export type Entry =
  | { readonly kind: "file"; readonly file: File }
  /** The sample, at the point and from the side where the visitor left it. */
  | { readonly kind: "sample"; readonly point: number; readonly tilt: number; readonly turn: number };

const key = "routereel-entry";
type Kept = { at: number; entry: Entry };

/** The work in progress, as this browser keeps it. */
export type Draft = { readonly project: Project; readonly output: Output };
export const draftName = "routereel-work";
export const draftVersion = 1;
/** Everything this app has put into the storage of the browser. */
export const forgetWork = (): Promise<unknown> => Promise.all([removeKey(key), removeKey(draftName)]);

export async function enterEditor(entry: Entry): Promise<void> {
  // Some browsers neither keep a file nor refuse it. A large one may take its time.
  const patience = 4000 + (entry.kind === "file" ? entry.file.size / 5000 : 0);
  await Promise.race([
    writeKey(key, { at: Date.now(), entry } satisfies Kept),
    new Promise<never>((_, refuse) => {
      setTimeout(() => refuse(new Error("The storage of this browser does not answer.")), patience);
    }),
  ]);
  location.assign("/editor/");
}

/** What the home page left, once. Something from an hour ago is not what this visit is about. */
export async function takeEntry(): Promise<Entry | null> {
  const kept = await readKey<Kept>(key).catch(() => undefined);
  if (!kept) return null;
  await removeKey(key).catch(() => undefined);
  return Date.now() - kept.at < 600_000 ? kept.entry : null;
}
export const routeFiles = ".gpx,.tcx,.fit,.kml,.kmz,.geojson,.json,.xml,.gz,.zip,application/gpx+xml,application/zip,application/octet-stream";
