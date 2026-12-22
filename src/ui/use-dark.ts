"use client";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

const never = () => () => undefined;

/**
 * Whether the page is dark. The server cannot know, so its page is light and
 * the first drawing in the browser has to be the same. Colours that differ in
 * that moment would stay the way the server wrote them.
 */
export function useDark(): boolean {
  const { resolvedTheme } = useTheme();
  const awake = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return awake && resolvedTheme === "dark";
}
