"use client";
import { useSyncExternalStore } from "react";
import { Keys } from "@/kit";

const keys: readonly [text: string, combination: string][] = [
  ["Play and pause", "space"],
  ["One step along the route", "arrowright"],
  ["A long step", "shift+arrowright"],
  ["Lay the map flat, and raise it again", "f"],
  ["Undo", "mod+z"],
  ["Redo", "mod+shift+z"],
  ["Open a file", "mod+o"],
  ["Save the video or the poster", "mod+s"],
  ["Show all keys", "?"],
];
const never = () => () => undefined;

/** Written with the signs of the keyboard in front of the visitor, so they appear once the page runs there. */
export function KeyList() {
  const here = useSyncExternalStore(never, () => true, () => false);
  return (
    <dl className="pairs">
      {keys.map(([text, combination]) => (
        <div key={combination}>
          <dt>{text}</dt>
          <dd>{here && <Keys combination={combination} />}</dd>
        </div>
      ))}
    </dl>
  );
}
