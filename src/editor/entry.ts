// How the home page hands something to the editor: through the storage of this
// browser, because a file cannot travel in an address.
import { readKey, removeKey, writeKey } from "@/kit";

export type Entry =
  | { readonly kind: "file"; readonly file: File }
  /** The sample, at the place and from the side where the visitor left it. */
  | { readonly kind: "sample"; readonly metres: number; readonly tilt: number; readonly turn: number };

const key = "routereel-entry";
type Kept = { at: number; entry: Entry };

export async function enterEditor(entry: Entry): Promise<void> {
  await writeKey(key, { at: Date.now(), entry } satisfies Kept);
  location.assign("/editor/");
}

/** What the home page left, once. Something from an hour ago is not what this visit is about. */
export async function takeEntry(): Promise<Entry | null> {
  const kept = await readKey<Kept>(key).catch(() => undefined);
  if (!kept) return null;
  await removeKey(key).catch(() => undefined);
  return Date.now() - kept.at < 600_000 ? kept.entry : null;
}
export const routeFiles = ".gpx,.tcx,.fit,.kml,.geojson,.json,.xml,.gz";
