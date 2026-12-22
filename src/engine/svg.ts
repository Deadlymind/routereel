// The poster as an SVG document: lines stay lines and words stay words.
import { type Letters, type Matrix, type Outline, type Pen, type Photograph, place, type Surface } from "./surface";

const clean = (text: string) => text.replace(/[&<>"]/g, (sign) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[sign] ?? sign);
const short = (value: number) => String(Math.round(value * 10) / 10);

/** Path data. Round outlines bend through the middle of each stretch, like the canvas does it. */
export function pathData({ parts, closed, round }: Outline, matrix: Matrix): string {
  let data = "";
  for (const part of parts) {
    const count = part.length / 2;
    if (count < 2) continue;
    const points: [number, number][] = [];
    for (let index = 0; index < count; index += 1) points.push(place(matrix, part[index * 2], part[index * 2 + 1]));
    const at = ([x, y]: [number, number]) => `${short(x)} ${short(y)}`;
    const middle = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (!round || count < 3) data += `M${at(points[0])}L${points.slice(1).map(at).join(" ")}${closed ? "Z" : ""}`;
    else if (closed) {
      data += `M${at(middle(points[count - 1], points[0]))}`;
      for (let index = 0; index < count; index += 1) data += `Q${at(points[index])} ${at(middle(points[index], points[(index + 1) % count]))}`;
      data += "Z";
    } else {
      data += `M${at(points[0])}`;
      for (let index = 1; index < count - 1; index += 1) data += `Q${at(points[index])} ${at(index === count - 2 ? points[count - 1] : middle(points[index], points[index + 1]))}`;
    }
  }
  return data;
}

type Options = { family: string; measure: Surface["measure"]; title: string };

export class SvgSurface implements Surface {
  readonly width: number;
  readonly height: number;
  private readonly options: Options;
  private readonly body: string[] = [];
  private clips = 0;
  /** Everything that was written, to find out which letters the document needs. */
  written = "";

  constructor(width: number, height: number, options: Options) {
    this.width = width;
    this.height = height;
    this.options = options;
  }

  private shade(alpha: number | undefined) {
    return alpha === undefined || alpha >= 1 ? "" : ` opacity="${Math.round(alpha * 1000) / 1000}"`;
  }

  fill(shape: Outline, matrix: Matrix, colour: string, alpha?: number): void {
    const data = pathData(shape, matrix);
    if (data) this.body.push(`<path d="${data}" fill="${colour}" fill-rule="evenodd"${this.shade(alpha)}/>`);
  }

  stroke(shape: Outline, matrix: Matrix, { colour, width, dash, cap = "round", alpha }: Pen): void {
    const data = pathData(shape, matrix);
    if (data) this.body.push(`<path d="${data}" fill="none" stroke="${colour}" stroke-width="${Math.round(width * 100) / 100}" stroke-linejoin="round" stroke-linecap="${cap}"${dash ? ` stroke-dasharray="${dash.map(short).join(" ")}"` : ""}${this.shade(alpha)}/>`);
  }

  disc(x: number, y: number, radius: number, colour: string, alpha?: number): void {
    this.body.push(`<circle cx="${short(x)}" cy="${short(y)}" r="${Math.round(radius * 100) / 100}" fill="${colour}"${this.shade(alpha)}/>`);
  }

  text(text: string, x: number, y: number, { size, weight, colour, align = "left", halo, haloWidth = size * 0.22, turn, alpha, tabular, rtl }: Letters): void {
    if (!text) return;
    this.written += text;
    // In right-to-left text, "start" is on the right.
    const anchor = align === "center" ? "middle" : (align === "left") !== Boolean(rtl) ? "start" : "end";
    const rim = halo ? ` stroke="${halo}" stroke-width="${short(haloWidth)}" stroke-linejoin="round" paint-order="stroke"` : "";
    const style = `${tabular ? "font-variant-numeric:tabular-nums;" : ""}${rtl ? "direction:rtl;" : ""}`;
    this.body.push(`<text x="${short(x)}" y="${short(y)}" font-size="${short(size)}" font-weight="${weight}" fill="${colour}" text-anchor="${anchor}"${rim}${turn ? ` transform="rotate(${short((turn * 180) / Math.PI)} ${short(x)} ${short(y)})"` : ""}${style ? ` style="${style}"` : ""}${this.shade(alpha)}>${clean(text)}</text>`);
  }

  measure(text: string, size: number, weight: number, tabular?: boolean): number {
    return this.options.measure(text, size, weight, tabular);
  }

  photo(photo: Photograph, x: number, y: number, width: number, height: number, turn = 0, alpha?: number): void {
    if (!photo.address) return;
    const middle = `${short(x + width / 2)} ${short(y + height / 2)}`;
    this.body.push(`<svg x="${short(x)}" y="${short(y)}" width="${short(width)}" height="${short(height)}" viewBox="0 0 ${photo.width} ${photo.height}" preserveAspectRatio="xMidYMid slice"${turn ? ` transform="rotate(${short((turn * 180) / Math.PI)} ${middle})"` : ""}${this.shade(alpha)}><image href="${photo.address}" width="${photo.width}" height="${photo.height}"/></svg>`);
  }

  within(shape: Outline, draw: () => void): void {
    this.clips += 1;
    const id = `cut-${this.clips}`;
    this.body.push(`<clipPath id="${id}"><path d="${pathData(shape, [1, 0, 0, 1, 0, 0])}"/></clipPath><g clip-path="url(#${id})">`);
    draw();
    this.body.push("</g>");
  }

  /** `faces` are @font-face rules that carry their typefaces with them. */
  document(faces = ""): string {
    const { family, title } = this.options;
    const face = faces ? `<style>${faces}</style>` : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.width}" height="${this.height}" viewBox="0 0 ${this.width} ${this.height}" font-family="${clean(family.replaceAll('"', "'"))}"><title>${clean(title)}</title>${face}${this.body.join("")}</svg>`;
  }
}
