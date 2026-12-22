import type { MetadataRoute } from "next";
import { appManifest } from "@/kit/manifest";
import { product } from "./product";

export const dynamic = "force-static";
export default function manifest(): MetadataRoute.Manifest {
  return appManifest(product.id, { description: product.about, themeColor: "#e3ead9", backgroundColor: "#e3ead9" });
}
