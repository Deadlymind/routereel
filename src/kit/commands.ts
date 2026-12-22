"use client";
// Everything a visitor can do on this page, in one list. The command palette
// shows it, the shortcut sheet prints it, and the keyboard runs it.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { isWriting, matches } from "./keys";

export type Command = {
  id: string;
  /** What it does, in the app's own words: "Download PNG". */
  title: string;
  /** Heading in the shortcut sheet. */
  group?: string;
  /** For example "mod+s" or "space". Several mean the same. */
  keys?: string | readonly string[];
  run: () => void;
  /** False hides it and switches its keys off. */
  when?: boolean;
  /** Other words people may search for. */
  also?: string;
  /** Let the keys work while writing in a field. On by default for combinations with mod. */
  whileWriting?: boolean;
  /** Keep it out of the palette, for keys that only make sense pressed. */
  onlyKeys?: boolean;
};

/** Without `run` for keys that a part of the page handles by itself: they are only listed. */
export type Listed = Omit<Command, "run"> & Partial<Pick<Command, "run">>;

type Entry = { current: readonly Listed[] };
const entries = new Set<Entry>();
let shown: readonly Listed[] = [];
const listeners = new Set<() => void>();

const collect = () => [...entries].flatMap((entry) => entry.current.filter((command) => command.when !== false));
const same = (a: readonly Listed[], b: readonly Listed[]) =>
  a.length === b.length && a.every((one, index) => one.id === b[index].id && one.title === b[index].title && String(one.keys) === String(b[index].keys));
function refresh(): void {
  const next = collect();
  if (same(next, shown)) return;
  shown = next;
  for (const listener of listeners) listener();
}

export const keysOf = (command: Pick<Listed, "keys">): readonly string[] => (typeof command.keys === "string" ? [command.keys] : (command.keys ?? []));

/** Offer these commands while the component is on the page. */
export function useCommands(commands: readonly Listed[]): void {
  const entry = useRef<Entry>({ current: [] });
  // Runs after every render, so the commands always see the latest state.
  useEffect(() => {
    entry.current.current = commands;
    entries.add(entry.current);
    refresh();
  });
  useEffect(() => {
    const mine = entry.current;
    return () => {
      entries.delete(mine);
      refresh();
    };
  }, []);
}

const none: readonly Listed[] = [];
export function useCommandList(): readonly Listed[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => shown,
    () => none,
  );
}

/** Run the newest version of a command. */
export function runCommand(id: string): void {
  collect()
    .find((command) => command.id === id)
    ?.run?.();
}

/** Listens for the keys. Mounted once, by <Kit>. */
export function useCommandKeys(): void {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const writing = isWriting(event.target);
      // An open dialog has the keyboard to itself.
      const dialog = document.querySelector("dialog:modal");
      for (const command of collect()) {
        if (!command.run) continue;
        const hit = keysOf(command).find((keys) => matches(keys, event));
        if (!hit) continue;
        if (writing && !(command.whileWriting ?? hit.includes("mod"))) continue;
        if (dialog && !(event.target instanceof Node && dialog.contains(event.target) && dialog.hasAttribute("data-commands"))) continue;
        // Space and Enter belong to the button that has the focus.
        if ((hit === "space" || hit === "enter") && event.target instanceof HTMLElement && event.target.closest("button, a, summary, [role=button]")) continue;
        event.preventDefault();
        command.run();
        return;
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
}
