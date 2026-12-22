import { Workshop } from "@/editor/Workshop";
import { pageMetadata } from "../product";

export const metadata = pageMetadata("/editor/", "Editor", "Open a GPX, TCX, FIT, KML or GeoJSON file, choose how the map looks, and save the way as a video or a poster.");
export default function Page() {
  return <Workshop />;
}
