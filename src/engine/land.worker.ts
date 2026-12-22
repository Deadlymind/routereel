import { makeLand, type Order } from "./workshop";

self.onmessage = ({ data }: MessageEvent<{ id: number; order: Order }>) => {
  try {
    self.postMessage({ id: data.id, land: makeLand(data.order) });
  } catch (problem) {
    self.postMessage({ id: data.id, problem: String(problem) });
  }
};
