"use client";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

const never = () => () => undefined;

/**
 * False in the page the server wrote, and in the first drawing in the browser,
 * which has to be the same. True from the second one on: then the page may
 * depend on things that only the browser knows.
 */
export const useAwake = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/** Whether the page is dark. Asked too early, the colours of the server would stay in the page. */
export function useDark(): boolean {
  const { resolvedTheme } = useTheme();
  return useAwake() && resolvedTheme === "dark";
}
