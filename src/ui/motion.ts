"use client";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

const query = "(prefers-reduced-motion: reduce)";
const listen = (change: () => void) => {
  const media = matchMedia(query);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
};
/** Whether this person asked for less movement. */
export const useStill = (): boolean => useSyncExternalStore(listen, () => matchMedia(query).matches, () => false);

/** Runs `step` before every picture of the screen while `running`, with the seconds since the last one. */
export function useFrames(running: boolean, step: (seconds: number) => void): void {
  const latest = useRef(step);
  useEffect(() => {
    latest.current = step;
  });
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let before = performance.now();
    const tick = (now: number) => {
      // After a pause of the browser the film goes on where it was.
      latest.current(Math.min(0.1, (now - before) / 1000));
      before = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running]);
}

type Glide = (seconds: number, step: (share: number) => void, done?: () => void) => void;
/** Moves from 0 to 1 once and reports every step. Starting again breaks off the run before, and so does `halt`. */
export function useGlide(): { readonly glide: Glide; readonly halt: () => void } {
  const frame = useRef(0);
  const halt = useCallback(() => cancelAnimationFrame(frame.current), []);
  useEffect(() => halt, [halt]);
  const glide = useCallback<Glide>((seconds, step, done) => {
    halt();
    const begin = performance.now();
    const tick = (now: number) => {
      const share = Math.min(1, (now - begin) / 1000 / seconds);
      step(share);
      if (share < 1) frame.current = requestAnimationFrame(tick);
      else done?.();
    };
    frame.current = requestAnimationFrame(tick);
  }, [halt]);
  return { glide, halt };
}
