"use client";
import { type RefObject, useEffect, useRef, useState } from "react";
import { Screen, type Showing } from "@/engine/screen";
import { useLocale } from "@/use-locale";
import { fontsReady, mapFamily } from "./fonts";

/** Whether an element is on screen, or was once when `once` is set. */
export function useSeen(target: RefObject<Element | null>, once = false, margin = "240px"): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = target.current;
    if (!element) return;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        setSeen(entry.isIntersecting);
        if (entry.isIntersecting && once) watcher.disconnect();
      },
      { rootMargin: margin },
    );
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [target, once, margin]);
  return seen;
}

/** True once the typefaces for this language are there. */
export function useMapFonts(): boolean {
  const lang = useLocale();
  const [ready, setReady] = useState("");
  useEffect(() => {
    let active = true;
    fontsReady(lang).then(() => {
      if (active) setReady(lang);
    });
    return () => {
      active = false;
    };
  }, [lang]);
  return ready === lang;
}

export type Room = { readonly width: number; readonly height: number; readonly dpr: number };

/**
 * Binds a canvas to a scene. `fixed` is the number of pixels of a picture with
 * a size of its own; without it the canvas has as many as it covers on the page.
 */
export function useScreen(canvas: RefObject<HTMLCanvasElement | null>, make: (room: Room) => Showing | null, { fixed, active = true }: { fixed?: { width: number; height: number }; active?: boolean } = {}) {
  const screen = useRef<Screen | null>(null);
  const fonts = useMapFonts();
  const [room, setRoom] = useState<Room | null>(null);
  const width = fixed?.width;
  const height = fixed?.height;

  useEffect(() => {
    const element = canvas.current;
    if (!element || !active || !fonts) return;
    const made = new Screen(element, mapFamily());
    screen.current = made;
    const measure = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const wide = width ?? element.clientWidth * dpr;
      const tall = height ?? element.clientHeight * dpr;
      if (wide < 2 || tall < 2) return;
      made.size(wide, tall);
      setRoom({ width: Math.round(wide), height: Math.round(tall), dpr });
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    return () => {
      watcher.disconnect();
      made.close();
      screen.current = null;
      setRoom(null);
    };
  }, [canvas, active, fonts, width, height]);

  // Every render of the component may bring another scene or moment. The screen draws only what changed.
  useEffect(() => {
    if (!room) return;
    const showing = make(room);
    if (showing) screen.current?.show(showing);
  });
  return { screen, ready: room !== null };
}
