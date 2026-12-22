// What a saved file is like. Kept beside the project, because nobody wants to undo a file format.
import type { Container } from "@/engine/film/encode";
import type { Size } from "./film-size";

export const papers = { A4: [2480, 3508], A3: [3508, 4961], A2: [4961, 7016] } as const;
export type Output = {
  readonly size: Size;
  readonly container: Container;
  readonly fps: 30 | 60;
  readonly paper: keyof typeof papers;
  readonly kind: "png" | "svg";
};
export const startOutput: Output = { size: "1080p", container: "mp4", fps: 30, paper: "A4", kind: "png" };
