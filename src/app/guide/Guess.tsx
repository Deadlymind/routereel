"use client";
import { Dices } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { onScreen, type View } from "@/engine/camera";
import type { Land } from "@/engine/land";
import { askLand } from "@/engine/land-client";
import { momentAt } from "@/engine/route";
import { makeScene, type Sign, startLook } from "@/engine/scene";
import { quiet } from "@/engine/screen";
import { outline, still, type Surface } from "@/engine/surface";
import { wordsFor } from "@/engine/words";
import { t } from "@/i18n";
import { sampleRoute } from "@/map/sample-scene";
import { captionOf, type Room, useScreen, useSeen } from "@/map/use-screen";
import { useDark } from "@/ui/awake";
import { useLocale } from "@/use-locale";

/** Where the heights are written, as shares of the way. */
const posts = [0.02, 0.17, 0.33, 0.52, 0.69, 0.88];

/** The same route twice: hanging in the air as the file knows it, and lying on land that was made up to fit. */
export function Guess() {
  const lang = useLocale();
  const dark = useDark();
  const { route } = sampleRoute();
  const known = useRef<HTMLCanvasElement>(null);
  const made = useRef<HTMLCanvasElement>(null);
  const near = useSeen(known);
  const [seed, setSeed] = useState(4);
  const [land, setLand] = useState<Land | null>(null);

  useEffect(() => {
    if (!near || !route.z) return;
    let active = true;
    askLand({ kind: "route", known: [{ x: route.x, y: route.y, z: route.z, count: route.count }], seed, water: null, units: "km" })
      .then((next) => {
        if (active) setLand(next);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [near, route, seed]);

  const words = useMemo(() => wordsFor(lang, "km", "pace"), [lang]);
  const [bare, full] = useMemo(() => {
    const signs = posts.map((share): Sign => {
      const { x, y, z } = momentAt(route, share * route.length);
      return { x, y, z, name: words.join(words.height(z)), kind: "place", height: null };
    });
    const look = { ...startLook, sheet: dark ? "Night hike" : "Meadow", tilt: 0.98, turn: -0.24, camera: "whole", ahead: false } as const;
    return [makeScene({ route, land: null, look: { ...look, lines: false }, signs, words }), makeScene({ route, land, look, signs, words })];
  }, [route, land, dark, words]);

  const show = (scene: typeof bare, canvas: HTMLCanvasElement | null, { width, height, dpr }: Room, over?: (surface: Surface, view: View) => void) => ({
    scene,
    tick: { ...quiet, metres: route.length },
    as: { box: { x: width * 0.13, y: height * 0.17, width: width * 0.74, height: height * 0.62 }, unit: 0.86 * dpr, avoid: captionOf(canvas, dpr) },
    marker: false,
    over,
  });
  useScreen(
    known,
    (room) =>
      show(bare, known.current, room, (surface, view) => {
        // A post for every few metres, from the way down to the floor. Between them there is nothing.
        const unit = 0.86 * room.dpr;
        const floor = (route.low ?? 0) - 40;
        const down: Float32Array[] = [];
        const foot: number[] = [];
        for (let metres = 0; metres <= route.length; metres += 60) {
          const { x, y, z } = momentAt(route, metres);
          const [ax, ay] = onScreen(view, { x, y, z });
          const [bx, by] = onScreen(view, { x, y, z: floor });
          foot.push(bx, by);
          if (by - ay > 8 * unit) down.push(Float32Array.from([ax, ay + 6 * unit, bx, by]));
        }
        const { ink } = bare.sheet;
        surface.stroke(outline([Float32Array.from(foot)], false), still, { colour: ink, width: 3 * unit, alpha: 0.4 });
        surface.stroke(outline(down, false), still, { colour: ink, width: 1.1 * unit, alpha: 0.34 });
      }),
    { active: near },
  );
  useScreen(made, (room) => land && show(full, made.current, room), { active: near });

  return (
    <section className="guess">
      <div className="page-body">
        <div className="guess-head">
          <h2>The line is true, the land is a guess</h2>
          <p>No map is downloaded for your route, because a map server would learn where you were. All RouteReel knows are the heights in your file. It bends a made-up landscape until it meets them, and cuts the result into layers.</p>
        </div>
        <div className="guess-maps">
          <figure>
            <canvas ref={known} role="img" aria-label={t("The route hangs in the air. Thin posts show how high it runs above an empty floor.")} />
            <figcaption>What your file knows</figcaption>
          </figure>
          <figure>
            <canvas ref={made} role="img" aria-label={t("The same route on a relief map with mountains that fit its heights.")} />
            <figcaption>What RouteReel makes of it</figcaption>
          </figure>
        </div>
        <div className="guess-foot">
          <button type="button" className="plain strong" onClick={() => setSeed((now) => now + 1)}>
            <Dices size={18} strokeWidth={2} aria-hidden="true" />
            Guess again
          </button>
          <p>The mountains change, the heights along the way stay.</p>
        </div>
      </div>
    </section>
  );
}
