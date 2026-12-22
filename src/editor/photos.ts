"use client";
// Takes photos in: reads where and when they were taken, and keeps a smaller
// copy without that information.
import { nothing, readShot, type Shot } from "@/engine/exif";
import type { Projection } from "@/engine/geo";
import { ToolError } from "@/engine/numbers";
import { guessZone, spot } from "@/engine/photos";
import { makeCanvas } from "@/engine/plates";
import { pointAt, type Route } from "@/engine/route";
import type { Picture } from "./project";

/** Longest side in pixels. More than this is never seen, not even in a 4K film. */
const largest = 1800;

async function shrink(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ToolError("This browser cannot open that kind of photo. Save it as JPEG first.");
  }
  const scale = Math.min(1, largest / Math.max(bitmap.width, bitmap.height));
  const { canvas, brush } = makeCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  brush.imageSmoothingQuality = "high";
  // A see-through picture lies on white paper.
  brush.fillStyle = "#ffffff";
  brush.fillRect(0, 0, canvas.width, canvas.height);
  brush.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = "toBlob" in canvas ? await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9)) : await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  if (!blob) throw new ToolError("This photo is too large for this browser. Make it smaller first.");
  return blob;
}

export type Taken = { readonly pictures: Picture[]; readonly failed: { readonly name: string; readonly why: unknown }[]; /** How many had nothing in them that says where they belong. */ readonly lost: number };

export async function takePhotos(files: readonly File[], whole: Route, flat: Projection, metres: number): Promise<Taken> {
  const failed: { name: string; why: unknown }[] = [];
  const open: { name: string; shot: Shot; blob: Blob }[] = [];
  for (const file of files) {
    try {
      const shot = readShot(new Uint8Array(await file.arrayBuffer()));
      open.push({ name: file.name, shot, blob: await shrink(file) });
    } catch (why) {
      failed.push({ name: file.name, why });
    }
  }
  const middle = flat.globe(whole.x[0], whole.y[0]);
  const zone = guessZone(
    open.map(({ shot }) => shot),
    whole,
    middle.lon,
  );
  let lost = 0;
  const pictures = open.map(({ shot, blob }): Picture => {
    const found = shot === nothing ? null : spot(shot, whole, flat.flat, zone);
    if (!found) lost += 1;
    return { id: crypto.randomUUID(), from: blob, caption: "", point: pointAt(whole, found?.metres ?? metres), how: found?.how ?? "hand" };
  });
  return { pictures, failed, lost };
}
