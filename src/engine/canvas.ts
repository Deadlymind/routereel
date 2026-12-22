// The surface for the screen, the video and the PNG.
import type { Letters, Matrix, Outline, Pen, Photograph, Surface } from "./surface";

export type Brush = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const paths = new WeakMap<Outline, Path2D>();

function trace({ parts, closed, round }: Outline, path: Path2D | Brush): void {
  for (const part of parts) {
    const count = part.length / 2;
    if (count < 2) continue;
    if (!round || count < 3) {
      path.moveTo(part[0], part[1]);
      for (let at = 2; at < part.length; at += 2) path.lineTo(part[at], part[at + 1]);
      if (closed) path.closePath();
      continue;
    }
    // Bends through the middle of each stretch, so that contour lines have no corners.
    if (closed) {
      const last = part.length - 2;
      path.moveTo((part[last] + part[0]) / 2, (part[last + 1] + part[1]) / 2);
      for (let at = 0; at <= last; at += 2) {
        const next = at === last ? 0 : at + 2;
        path.quadraticCurveTo(part[at], part[at + 1], (part[at] + part[next]) / 2, (part[at + 1] + part[next + 1]) / 2);
      }
      path.closePath();
    } else {
      path.moveTo(part[0], part[1]);
      for (let index = 1; index < count - 1; index += 1) {
        const at = index * 2;
        const end = index === count - 2;
        path.quadraticCurveTo(part[at], part[at + 1], end ? part[at + 2] : (part[at] + part[at + 2]) / 2, end ? part[at + 3] : (part[at + 1] + part[at + 3]) / 2);
      }
    }
  }
}

/** The land is made of round outlines and drawn again and again, so their paths are kept. */
function kept(shape: Outline): Path2D {
  let path = paths.get(shape);
  if (!path) {
    path = new Path2D();
    trace(shape, path);
    paths.set(shape, path);
  }
  return path;
}

const digit = /\p{Nd}/u;

export class CanvasSurface implements Surface {
  readonly width: number;
  readonly height: number;
  private readonly brush: Brush;
  private readonly family: string;
  private readonly cells = new Map<string, number>();

  constructor(brush: Brush, family: string) {
    this.brush = brush;
    this.width = brush.canvas.width;
    this.height = brush.canvas.height;
    this.family = family;
  }

  fill(shape: Outline, matrix: Matrix, colour: string, alpha = 1): void {
    const { brush } = this;
    brush.globalAlpha = alpha;
    brush.fillStyle = colour;
    brush.setTransform(...matrix);
    if (shape.round) brush.fill(kept(shape), "evenodd");
    else {
      brush.beginPath();
      trace(shape, brush);
      brush.fill("evenodd");
    }
    brush.setTransform(1, 0, 0, 1, 0, 0);
    brush.globalAlpha = 1;
  }

  stroke(shape: Outline, matrix: Matrix, { colour, width, dash, cap = "round", alpha = 1 }: Pen): void {
    const { brush } = this;
    brush.globalAlpha = alpha;
    brush.strokeStyle = colour;
    brush.lineWidth = width;
    brush.lineCap = cap;
    brush.lineJoin = "round";
    brush.setLineDash(dash ? [...dash] : []);
    if (shape.round) {
      // Only the line is squeezed by the tilt, not the pen.
      const path = new Path2D();
      const [a, b, c, d, e, f] = matrix;
      path.addPath(kept(shape), { a, b, c, d, e, f });
      brush.stroke(path);
    } else {
      brush.beginPath();
      trace(shape, brush);
      brush.stroke();
    }
    brush.globalAlpha = 1;
  }

  disc(x: number, y: number, radius: number, colour: string, alpha = 1): void {
    const { brush } = this;
    brush.globalAlpha = alpha;
    brush.fillStyle = colour;
    brush.beginPath();
    brush.arc(x, y, Math.max(0, radius), 0, Math.PI * 2);
    brush.fill();
    brush.globalAlpha = 1;
  }

  private font(size: number, weight: number): void {
    this.brush.font = `${weight} ${size}px ${this.family}`;
  }

  /** The widest digit, for numbers that must not jump while they run. */
  private cell(size: number, weight: number): number {
    const key = `${weight}`;
    let share = this.cells.get(key);
    if (share === undefined) {
      this.font(100, weight);
      share = Math.max(...[..."0123456789"].map((sign) => this.brush.measureText(sign).width)) / 100;
      this.cells.set(key, share);
    }
    return share * size;
  }

  measure(text: string, size: number, weight: number, tabular = false): number {
    const cell = tabular ? this.cell(size, weight) : 0;
    this.font(size, weight);
    if (!tabular) return this.brush.measureText(text).width;
    return [...text].reduce((sum, sign) => sum + (digit.test(sign) ? cell : this.brush.measureText(sign).width), 0);
  }

  text(text: string, x: number, y: number, { size, weight, colour, align = "left", halo, haloWidth = size * 0.22, turn = 0, alpha = 1, tabular, rtl }: Letters): void {
    if (!text) return;
    const { brush } = this;
    brush.globalAlpha = alpha;
    brush.fillStyle = colour;
    brush.lineJoin = "round";
    brush.setLineDash([]);
    if (turn) {
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      brush.setTransform(cos, sin, -sin, cos, x, y);
    } else brush.setTransform(1, 0, 0, 1, x, y);
    brush.direction = rtl ? "rtl" : "ltr";
    const write = (part: string, at: number) => {
      if (halo) {
        brush.strokeStyle = halo;
        brush.lineWidth = haloWidth;
        brush.strokeText(part, at, 0);
      }
    };
    if (tabular && digit.test(text)) {
      const cell = this.cell(size, weight);
      this.font(size, weight);
      const signs = [...text].map((sign) => ({ sign, wide: digit.test(sign) ? cell : brush.measureText(sign).width }));
      const all = signs.reduce((sum, { wide }) => sum + wide, 0);
      const start = align === "center" ? -all / 2 : align === "right" ? -all : 0;
      brush.textAlign = "center";
      // First all rims, or a rim would cover the digit before.
      for (const layer of halo ? [write, (part: string, at: number) => brush.fillText(part, at, 0)] : [(part: string, at: number) => brush.fillText(part, at, 0)]) {
        let at = start;
        for (const { sign, wide } of signs) {
          layer(sign, at + wide / 2);
          at += wide;
        }
      }
    } else {
      this.font(size, weight);
      brush.textAlign = align;
      write(text, 0);
      brush.fillText(text, 0, 0);
    }
    brush.setTransform(1, 0, 0, 1, 0, 0);
    brush.globalAlpha = 1;
  }

  photo({ bitmap, width: wide, height: tall }: Photograph, x: number, y: number, width: number, height: number, turn = 0, alpha = 1): void {
    if (!bitmap || width <= 0 || height <= 0) return;
    const { brush } = this;
    const scale = Math.max(width / wide, height / tall);
    const cutWide = width / scale;
    const cutTall = height / scale;
    brush.globalAlpha = alpha;
    brush.imageSmoothingQuality = "high";
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    brush.setTransform(cos, sin, -sin, cos, x + width / 2, y + height / 2);
    brush.drawImage(bitmap, (wide - cutWide) / 2, (tall - cutTall) / 2, cutWide, cutTall, -width / 2, -height / 2, width, height);
    brush.setTransform(1, 0, 0, 1, 0, 0);
    brush.globalAlpha = 1;
  }

  within(shape: Outline, draw: () => void): void {
    const { brush } = this;
    brush.save();
    brush.beginPath();
    trace(shape, brush);
    brush.clip();
    draw();
    brush.restore();
  }
}
