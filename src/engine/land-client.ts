// Asks the worker for land. Where workers are not allowed, the page does the work itself.
import type { Land } from "./land";
import type { Order } from "./workshop";

type Reply = { id: number; land?: Land | null; problem?: string };
type Waiting = { order: Order; give: (land: Land | null) => void; fail: (problem: unknown) => void };

let worker: Worker | null = null;
let broken = false;
let count = 0;
const waiting = new Map<number, Waiting>();

const onPage = async ({ order, give, fail }: Waiting): Promise<void> => {
  try {
    give((await import("./workshop")).makeLand(order));
  } catch (problem) {
    fail(problem);
  }
};

function start(): Worker | null {
  if (worker || broken) return worker;
  try {
    worker = new Worker(new URL("./land.worker.ts", import.meta.url), { type: "module" });
  } catch {
    broken = true;
    return null;
  }
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    const one = waiting.get(data.id);
    waiting.delete(data.id);
    if (!one) return;
    if (data.problem === undefined) one.give(data.land ?? null);
    else one.fail(new Error(data.problem));
  };
  worker.onerror = (event) => {
    event.preventDefault();
    broken = true;
    worker?.terminate();
    worker = null;
    for (const one of waiting.values()) void onPage(one);
    waiting.clear();
  };
  return worker;
}

export function askLand(order: Order): Promise<Land | null> {
  return new Promise((give, fail) => {
    const one = { order, give, fail };
    const helper = start();
    if (!helper) {
      void onPage(one);
      return;
    }
    count += 1;
    waiting.set(count, one);
    helper.postMessage({ id: count, order });
  });
}
