import { clamp, ToolError } from "./media";
import type { RouteText } from "./presentation";

export type GeoPoint = { lat: number; lon: number; ele?: number };
const rad = Math.PI / 180;
const earth = 6371008.8;
const wrap = (d: number) => ((d + 540) % 360) - 180;
export function distance(a: GeoPoint, b: GeoPoint) {
  const dx = wrap(b.lon - a.lon) * rad;
  const dy = (b.lat - a.lat) * rad;
  const q =
    Math.sin(dy / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dx / 2) ** 2;
  return 2 * earth * Math.asin(Math.sqrt(clamp(q)));
}

function numeric(v: unknown) {
  if (typeof v === "number") return v;
  return typeof v === "string" && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim())
    ? Number(v) : NaN;
}
function coord(lon: unknown, lat: unknown, ele: unknown): GeoPoint {
  return {
    lon: numeric(lon),
    lat: numeric(lat),
    ele: ele == null || (typeof ele === "string" && !ele.trim()) ? undefined : numeric(ele),
  };
}

function position(value: unknown): GeoPoint {
  if (!Array.isArray(value) || value.length < 2 || !value.every(Number.isFinite))
    throw new ToolError("This track contains invalid coordinates.");
  return { lon: value[0], lat: value[1], ele: value[2] };
}

export function parseSegments(input: string): GeoPoint[][] {
  const text = input.trim();
  const lines: GeoPoint[][] = [];
  if (text.startsWith("{")) {
    function read(obj: unknown, depth = 0) {
      if (depth > 32) throw new ToolError("Invalid GeoJSON. Check your file and try again.");
      if (!obj || typeof obj !== "object") return;
      const g = obj as Record<string, unknown>;
      if (g.type === "FeatureCollection" && Array.isArray(g.features)) {
        for (const feature of g.features) read(feature, depth + 1);
        return;
      }
      if (g.type === "Feature") {
        read(g.geometry, depth + 1);
        return;
      }
      if (g.type === "GeometryCollection" && Array.isArray(g.geometries)) {
        for (const geometry of g.geometries) read(geometry, depth + 1);
        return;
      }
      if (g.type === "MultiLineString" && Array.isArray(g.coordinates)) {
        for (const cs of g.coordinates)
          read({ type: "LineString", coordinates: cs }, depth + 1);
        return;
      }
      if (g.type === "LineString") {
        if (!Array.isArray(g.coordinates) || g.coordinates.length > 250000)
          throw new ToolError("Choose a track with 2 to 250,000 points.");
        lines.push(g.coordinates.map(position));
      }
    }
    read(JSON.parse(text));
  } else {
    if (!text.startsWith("<") || /<!DOCTYPE|<!ENTITY/i.test(text))
      throw new ToolError("Choose a GPX, KML or GeoJSON file with a route.");
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.getElementsByTagName("parsererror").length)
      throw new ToolError("Could not read this XML file.");
    for (const line of doc.getElementsByTagNameNS("*", "LineString")) {
      const csv =
        line.getElementsByTagNameNS("*", "coordinates")[0]?.textContent || "";
      lines.push(
        csv
          .trim()
          .split(/\s+/)
          .map((p) => {
            const [x, y, z] = p.split(",");
            return coord(x, y, z);
          }),
      );
    }
    for (const seg of [
      ...doc.getElementsByTagNameNS("*", "trkseg"),
      ...doc.getElementsByTagNameNS("*", "rte"),
    ]) {
      const key = seg.localName === "rte" ? "rtept" : "trkpt";
      lines.push(
        Array.from(seg.getElementsByTagNameNS("*", key), (p) =>
          coord(
            p.getAttribute("lon"),
            p.getAttribute("lat"),
            p.getElementsByTagNameNS("*", "ele")[0]?.textContent,
          ),
        ),
      );
    }
  }
  const segments = lines.filter((s) => s.length >= 2);
  if (!segments.length)
    throw new ToolError(
      "No route was found. Use a GPX track or route, KML LineString or GeoJSON LineString.",
    );
  // Preserve source order so the user can identify a segment in the original file.
  return segments;
}

export function largestSegment(segments: GeoPoint[][]) {
  return segments.reduce((best, points, i) =>
    points.length > segments[best].length ? i : best, 0);
}

export function parseRoute(input: string): GeoPoint[] {
  const segments = parseSegments(input);
  return segments[largestSegment(segments)];
}

/** Metres climbed. The height of a GPS device wobbles by a metre or two: a rise counts once it is more than that. */
export function climbed(heights: readonly number[], starts: ReadonlySet<number>, doubt = 3): number {
  let total = 0,
    low = heights[0],
    high = heights[0];
  const close = () => {
    if (high - low >= doubt) total += high - low;
  };
  for (const [at, height] of heights.entries()) {
    const fresh = starts.has(at);
    if (!fresh && height > high) high = height;
    else if (fresh || height < high - doubt || height < low) {
      close();
      low = height;
      high = height;
    }
  }
  if (heights.length) close();
  return total;
}

export function project(points: GeoPoint[]) {
  if (points.length < 2 || points.length > 250000)
    throw new ToolError("Choose a track with 2 to 250,000 points.");
  if (
    points.some(
      (p) =>
        !Number.isFinite(p.lat) ||
        !Number.isFinite(p.lon) ||
        (p.ele !== undefined && (!Number.isFinite(p.ele) || Math.abs(p.ele) > 1_000_000)) ||
        Math.abs(p.lat) > 90 ||
        Math.abs(p.lon) > 180,
    )
  )
    throw new ToolError("This track contains invalid coordinates.");
  const first = points[0];
  let x = 0,
    total = 0,
    west = 0,
    north = 0,
    east = 0,
    south = 0,
    low = Infinity,
    high = -Infinity;
  const scale = Math.max(
    0.001,
    Math.cos((points.reduce((a, p) => a + p.lat, 0) / points.length) * rad),
  );
  const step = Math.ceil(points.length / 3200);
  const line = [];
  const heights: number[] = [];
  const starts = new Set<number>();
  for (const [i, p] of points.entries()) {
    const q = points[Math.max(0, i - 1)];
    x += wrap(p.lon - q.lon) * scale;
    const y = first.lat - p.lat;
    total += distance(q, p);
    if (p.ele !== undefined) {
      if (q.ele === undefined) starts.add(heights.length);
      heights.push(p.ele);
      low = Math.min(low, p.ele);
      high = Math.max(high, p.ele);
    }
    west = Math.min(west, x);
    east = Math.max(east, x);
    south = Math.max(south, y);
    north = Math.min(north, y);
    if (i % step === 0 || i === points.length - 1)
      line.push({ x, y, d: total, z: p.ele });
  }
  if (total < 0.1) throw new ToolError("This route has no measurable distance.");
  return {
    line,
    total,
    climb: climbed(heights, starts),
    west,
    east,
    north,
    south,
    low,
    high,
    count: points.length,
    elevation: points.every((p) => p.ele !== undefined),
  };
}
export type Path = ReturnType<typeof project>;

export function demo(): GeoPoint[] {
  const anchors = [
    [0, 0],
    [0.09, 0.075],
    [0.15, 0.064],
    [0.16, 0.12],
    [0.23, 0.15],
    [0.3, 0.114],
    [0.26, 0.046],
    [0.21, 0.037],
    [0.17, -0.12],
    [0.21, -0.176],
    [0.25, -0.142],
    [0.3, -0.15],
    [0.38, -0.095],
    [0.48, -0.145],
    [0.52, -0.207],
    [0.63, -0.19],
    [0.68, -0.22],
    [0.74, -0.125],
    [0.79, -0.12],
    [0.83, -0.03],
    [0.91, 0.03],
    [0.915, 0.09],
    [1, 0.14],
    [0.95, 0.23],
    [0.85, 0.19],
    [0.79, 0.225],
    [0.74, 0.135],
    [0.66, 0.15],
    [0.59, 0.07],
    [0.51, 0.13],
    [0.45, 0.08],
    [0.39, 0.15],
    [0.38, 0.226],
    [0.24, 0.21],
    [0.17, 0.24],
    [0.11, 0.17],
    [0.03, 0.145],
    [0, 0.06],
    [0.035, 0.024],
  ];
  return Array.from({ length: 761 }, (_, n) => {
    const i = Math.min(37, Math.floor(n / 20)),
      f = n / 20 - i;
    const [a, b] = anchors[i],
      [u, v] = anchors[i + 1];
    const bend =
      0.09 * Math.sin(f * Math.PI * 3) + 0.05 * Math.sin(f * Math.PI * 8);
    const x = a + (u - a) * f + (v - b) * bend;
    const y = b + (v - b) * f + (a - u) * bend;
    return {
      lat: 46.2 - y * 0.041,
      lon: 6.2 + x * 0.059,
      ele:
        670 +
        172 * Math.sin((n / 760) * Math.PI) +
        38 * Math.cos(n * 0.029) +
        8 * Math.sin(n * 0.087),
    };
  });
}

export const palettes = {
  Lagoon: ["#081f29", "#1ed5c2", "#e2fff7", "#98bdbe"],
  Mirage: ["#271a2f", "#ffa363", "#fff5d6", "#c9b7c8"],
  Glacier: ["#111633", "#91baff", "#f2fbff", "#bbc4ec"],
  Field: ["#e7efdf", "#207452", "#102f2a", "#3a685a"],
};
export type Settings = {
  title: string;
  theme: keyof typeof palettes;
  unit: "km" | "mi";
  stroke: number;
  terrain: boolean;
  ahead: boolean;
  profile: boolean;
  activity: string;
};

export function render(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  path: Path,
  progress: number,
  s: Settings,
  text: RouteText,
) {
  const [bg, accent, ink, muted] = palettes[s.theme];
  const scale = Math.min(w, h);
  const tall = w < h * 1.16;
  const x0 = 0.061 * w;
  const bh = s.profile && path.elevation;
  const bodyH = h * (bh ? 0.54 : 0.64);
  const bodyW = w * 0.81;
  const k = Math.min(
    bodyW / (path.east - path.west || 1e-9),
    bodyH / (path.south - path.north || 1e-9),
  );
  const cx = w * 0.5 - (path.east + path.west) * k * 0.5;
  const cy = h * (bh ? 0.494 : 0.54) - (path.north + path.south) * k * 0.5;
  const at = clamp(progress) * path.total;
  const line = path.line;
  let i = 1;
  while (i < line.length - 1 && line[i].d < at) i++;
  const a = line[i - 1],
    b = line[i],
    frac = (at - a.d) / (b.d - a.d || 1);
  const x = cx + (a.x + (b.x - a.x) * frac) * k,
    y = cy + (a.y + (b.y - a.y) * frac) * k;
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  const halo = c.createRadialGradient(x, y, 0, x, y, scale * 0.77);
  halo.addColorStop(0, accent + "25");
  halo.addColorStop(1, accent + "00");
  c.fillStyle = halo;
  c.fillRect(0, 0, w, h);
  if (s.terrain) {
    c.lineWidth = scale * 0.0011;
    for (let n = 0; n < 48; n++) {
      c.strokeStyle = muted + (n % 5 ? "1c" : "37");
      c.beginPath();
      for (let j = 0; j <= 108; j++) {
        const u = j / 108,
          r = n / 35;
        const z =
          0.084 * Math.sin(u * 8 + Math.sin(r * 6)) +
          0.03 * Math.sin(u * 17 + r * 3) +
          0.021 * Math.sin(u * 29 + r * 7) +
          0.008 * Math.cos(u * 67 - r * 5);
        c.lineTo(w * u, h * (r - 0.19 + z));
      }
      c.stroke();
    }
  }
  c.lineJoin = "round";
  c.lineCap = "round";
  function trace(count: number, back: boolean) {
    c.beginPath();
    for (let j = 0; j < count; j++)
      c.lineTo(cx + k * line[j].x, cy + k * line[j].y);
    if (!back) c.lineTo(x, y);
    c.strokeStyle = back ? muted + "6a" : accent;
    c.lineWidth = (scale * s.stroke) / 1000;
    c.stroke();
  }
  function dot(px: number, py: number, r: number, fill: string) {
    c.beginPath();
    c.arc(px, py, r * scale, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  }
  if (s.ahead) trace(line.length, true);
  c.shadowColor = accent + "7c";
  c.shadowBlur = scale * 0.019;
  trace(i, false);
  c.shadowBlur = 0;
  for (const p of s.ahead ? [line[0], line[line.length - 1]] : [line[0]]) {
    dot(cx + p.x * k, cy + p.y * k, 0.012, ink);
    dot(cx + p.x * k, cy + p.y * k, 0.007, bg);
  }
  dot(x, y, 0.037, accent + "40");
  dot(x, y, 0.018, ink);
  dot(x, y, 0.011, accent);
  function label(
    t: string,
    xx: number,
    yy: number,
    size: number,
    color: string,
    right = false,
    limit = 0.55,
    mono = false,
  ) {
    c.fillStyle = color;
    c.direction = text.rtl ? "rtl" : "ltr";
    c.textAlign = right !== text.rtl ? "right" : "left";
    c.font =
      "bold " +
      size * scale +
      'px "Loadout Script", ' +
      (mono ? "monospace" : "Arial,sans-serif");
    // Mirror the captions only. The track must keep its geographic orientation.
    c.fillText(t, text.rtl ? w - xx : xx, yy, w * limit);
  }
  // Preserve joining scripts, combining marks and emoji in custom activities.
  if (/^[\p{Script=Latin} ]+$/u.test(s.activity))
    c.letterSpacing = scale * 0.008 + "px";
  label(
    s.activity,
    x0,
    h * 0.068,
    0.017,
    accent,
    false,
    0.55,
    true,
  );
  c.letterSpacing = "0px";
  label(s.title, x0, h * 0.146, tall ? 0.044 : 0.058, ink);
  label(
    text.distance(at),
    w - x0,
    h * 0.106,
    tall ? 0.042 : 0.062,
    ink,
    true,
    0.33,
  );
  label(
    text.completion[Math.round(clamp(progress) * 100)],
    w - x0,
    h * 0.15,
    0.017,
    muted,
    true,
    0.33,
    true,
  );
  if (bh) {
    const chartY = h * 0.925;
    const chartH = h * 0.088;
    const ew = w - 2 * x0;
    c.beginPath();
    c.moveTo(x0, chartY);
    for (const p of line)
      c.lineTo(
        x0 + (ew * p.d) / path.total,
        chartY -
          scale * 0.004 -
          (chartH * ((p.z || 0) - path.low)) / (path.high - path.low || 1),
      );
    c.lineTo(w - x0, chartY);
    c.closePath();
    c.fillStyle = muted + "36";
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = accent + "a6";
    c.fillRect(x0, chartY - chartH * 2, progress * ew, chartH * 2);
    c.restore();
    c.fillStyle = ink;
    c.fillRect(
      x0 + ew * progress,
      chartY - chartH * 1.2,
      scale * 0.0028,
      chartH * 1.2,
    );
  }
  label(
    text.total,
    x0,
    h * 0.964,
    0.019,
    muted,
    false,
    0.43,
    true,
  );
  if (path.elevation)
    label(
      text.ascent,
      w - x0,
      h * 0.964,
      0.019,
      muted,
      true,
      0.43,
      true,
    );
}
