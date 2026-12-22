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

const wait = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

export function useSaving(project: Project, made: Made, output: Output, player: Player) {
  const latest = useRef({ project, made, output, player });
  useEffect(() => {
    latest.current = { project, made, output, player };
  });
  const [share, setShare] = useState<number | null>(null);
  const control = useRef<AbortController | null>(null);
  const cancel = useCallback(() => control.current?.abort(), []);
  useEffect(() => cancel, [cancel]);

  // Closing the tab now would lose the file that is being made.
  const busy = share !== null;
  useEffect(() => {
    if (!busy) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [busy]);

  /** Everything as it is now, once the land and the photos of the last change are there. */
  const settled = useCallback(async (signal?: AbortSignal) => {
    for (let round = 0; round < 400 && !(latest.current.made.landReady && latest.current.made.photosReady); round += 1) {
      signal?.throwIfAborted();
      await wait(50);
    }
    return latest.current;
  }, []);

  /** Runs one job at a time and explains what went wrong. */
  const run = useCallback(async (job: (signal: AbortSignal) => Promise<void>, sorry: string) => {
    if (control.current) return;
    const mine = new AbortController();
    control.current = mine;
    setShare(0);
    try {
      await job(mine.signal);
    } catch (problem) {
      if (!mine.signal.aborted) toast.error(explain(problem, sorry));
    } finally {
      control.current = null;
      setShare(null);
    }
  }, []);

  const saveFilm = useCallback(
    () =>
      run(async (signal) => {
        latest.current.player.pause();
        const { made: now, project: then, output: wanted, player: hand } = await settled(signal);
        if (!now.scene || !now.clock) return;
        const back = hand.seconds;
        const { total } = now.clock;
        let before = -1;
        try {
          const blob = await makeFilm({
            scene: now.scene,
            clock: now.clock,
            ...pixelsFor(wanted.size, ratioOf(then)),
            fps: wanted.fps,
            container: wanted.container,
            signal,
            onProgress: (done) => {
              const whole = Math.floor(done * 100) / 100;
              if (whole === before) return;
              before = whole;
              setShare(whole);
              // The stage shows the picture that is being written.
              latest.current.player.jump(whole * total);
            },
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
      run(async (signal) => {
        const { made: now, project: then, output: wanted } = await settled(signal);
        if (!now.scene) return;
        const [wide, tall] = then.paper === "portrait" ? papers[wanted.paper] : [papers[wanted.paper][1], papers[wanted.paper][0]];
        const blob = wanted.kind === "svg" ? await posterSvg(now.scene, Math.round((1000 * wide) / Math.min(wide, tall)), Math.round((1000 * tall) / Math.min(wide, tall))) : await stillPng({ scene: now.scene, width: wide, height: tall, as: "poster" });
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
      run(async () => {
        const [file] = await makeFrame();
        if (file) save(file, file.name);
      }, "The picture could not be made. Choose a smaller size."),
    [run, makeFrame],
  );
  return { share, cancel, saveFilm, savePoster, saveFrame, makeFrame };
}
