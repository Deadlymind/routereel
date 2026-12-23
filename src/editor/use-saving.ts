"use client";
// Making the files: the film, the poster, a single picture.
import { useCallback, useEffect, useRef, useState } from "react";
import { explain } from "@/engine/numbers";
import { fileName, save, toast } from "@/kit";
import { posterSvg, stillPng } from "@/map/output";
import { makeFilm } from "./film";
import { pixelsFor } from "./film-size";
import { type Output, papers } from "./output";
import { type Project, ratioOf } from "./project";
import type { Player } from "./use-player";
import type { Made } from "./use-made";

/** The file that is being made, and how much of it is done, from 0 to 1. */
export type Work = { readonly what: "film" | "poster" | "frame"; readonly share: number };

const wait = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
/** How long the land and the photos of the last change may take. */
const patience = 60_000;
/** Passes on whole percents, and each of them once. */
const percents = (report: (share: number) => void) => {
  let before = 0;
  return (done: number) => {
    const share = Math.floor(done * 100) / 100;
    if (share === before) return;
    before = share;
    report(share);
  };
};

export function useSaving(project: Project, made: Made, output: Output, player: Player) {
  const latest = useRef({ project, made, output, player });
  useEffect(() => {
    latest.current = { project, made, output, player };
  });
  const [work, setWork] = useState<Work | null>(null);
  const control = useRef<AbortController | null>(null);
  const cancel = useCallback(() => control.current?.abort(), []);
  useEffect(() => cancel, [cancel]);

  // Closing the tab now would lose the file that is being made.
  const busy = work !== null;
  useEffect(() => {
    if (!busy) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [busy]);

  /** Everything as it is now, once the land and the photos of the last change are there. */
  const settled = useCallback(async (signal?: AbortSignal) => {
    const until = performance.now() + patience;
    while (!(latest.current.made.landReady && latest.current.made.photosReady)) {
      signal?.throwIfAborted();
      // Without them the file would look finished, and nobody would be told what is missing.
      if (performance.now() > until) throw new Error("The land or the photos of the last change never came.");
      await wait(50);
    }
    return latest.current;
  }, []);

  /** Runs one job at a time and explains what went wrong. */
  const run = useCallback(async (what: Work["what"], job: (signal: AbortSignal) => Promise<void>, sorry: string) => {
    if (control.current) return;
    const mine = new AbortController();
    control.current = mine;
    setWork({ what, share: 0 });
    try {
      await job(mine.signal);
    } catch (problem) {
      if (!mine.signal.aborted) toast.error(explain(problem, sorry));
    } finally {
      control.current = null;
      setWork(null);
    }
  }, []);

  const saveFilm = useCallback(
    () =>
      run("film", async (signal) => {
        latest.current.player.pause();
        const { made: now, project: then, output: wanted, player: hand } = await settled(signal);
        if (!now.scene || !now.clock) return;
        const back = hand.seconds;
        const { total } = now.clock;
        try {
          const blob = await makeFilm({
            scene: now.scene,
            clock: now.clock,
            ...pixelsFor(wanted.size, ratioOf(then)),
            fps: wanted.fps,
            container: wanted.container,
            signal,
            onProgress: percents((share) => {
              setWork({ what: "film", share });
              // The stage shows the picture that is being written.
              latest.current.player.jump(share * total);
            }),
          });
          save(blob, fileName(now.title, blob.type.includes("webm") ? "webm" : "mp4", "route"));
        } finally {
          latest.current.player.jump(back);
        }
      }, "Could not save the video. Try again."),
    [run, settled],
  );

  const savePoster = useCallback(
    () =>
      run("poster", async (signal) => {
        const { made: now, project: then, output: wanted } = await settled(signal);
        if (!now.scene) return;
        const [wide, tall] = then.paper === "portrait" ? papers[wanted.paper] : [papers[wanted.paper][1], papers[wanted.paper][0]];
        const least = Math.min(wide, tall);
        const blob =
          wanted.kind === "svg"
            ? await posterSvg(now.scene, Math.round((1000 * wide) / least), Math.round((1000 * tall) / least))
            : await stillPng({ scene: now.scene, width: wide, height: tall, as: "poster" }, { signal, onProgress: percents((share) => setWork({ what: "poster", share })) });
        signal.throwIfAborted();
        save(blob, fileName(now.title, wanted.kind, "route"));
      }, "The picture could not be made. Choose a smaller size."),
    [run, settled],
  );

  /** What stands on the stage, as a picture of its own. */
  const makeFrame = useCallback(async (): Promise<File[]> => {
    const { made: now, project: then, output: wanted, player: hand } = await settled();
    if (!now.scene) return [];
    const blob =
      then.as === "poster"
        ? await stillPng({ scene: now.scene, width: then.paper === "portrait" ? 1240 : 1754, height: then.paper === "portrait" ? 1754 : 1240, as: "poster" })
        : await stillPng({ scene: now.scene, ...pixelsFor(wanted.size, ratioOf(then)), as: "film", tick: hand.tick });
    return [new File([blob], fileName(now.title, "png", "route"), { type: "image/png" })];
  }, [settled]);

  const saveFrame = useCallback(
    () =>
      run("frame", async () => {
        const [file] = await makeFrame();
        if (file) save(file, file.name);
      }, "The picture could not be made. Choose a smaller size."),
    [run, makeFrame],
  );
  return { work, cancel, saveFilm, savePoster, saveFrame, makeFrame };
}
