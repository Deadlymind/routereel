// Writes the visible part of a route as a GPX file. What was cut out for the
// video is missing here too, so the file can be passed on.
import type { Projection } from "./geo";
import type { Route } from "./route";
import { asXml } from "./xml";

export function writeGpx(route: Route, { globe }: Projection, name: string): string {
  const pens = new Set(route.starts);
  const { clock, origin, count } = route;
  // Walked from the other end, the recording runs backwards. A clock never does: the way keeps its first moment, its pace and its rests.
  const back = clock && origin[count - 1] < origin[0] ? clock[0] + clock[count - 1] : null;
  let body = "";
  for (let at = 0; at < count; at += 1) {
    if (pens.has(at)) body += at ? "</trkseg><trkseg>" : "<trkseg>";
    const { lat, lon } = globe(route.x[at], route.y[at]);
    const height = route.z ? `<ele>${route.z[at].toFixed(1)}</ele>` : "";
    const time = clock ? `<time>${new Date(Math.round((back === null ? clock[at] : back - clock[at]) * 1000)).toISOString()}</time>` : "";
    const heart = route.heart ? `<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${Math.round(route.heart[at])}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>` : "";
    body += `\n<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}">${height}${time}${heart}</trkpt>`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="RouteReel" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
<trk><name>${asXml(name)}</name>${body}</trkseg></trk>
</gpx>
`;
}
