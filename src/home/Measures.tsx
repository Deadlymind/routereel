"use client";
import { useTheme } from "next-themes";
import { useMemo, useRef, useState } from "react";
import { type Measure, measures } from "@/engine/colour";
import { makeScene, startLook } from "@/engine/scene";
import { quiet } from "@/engine/screen";
import { wordsFor } from "@/engine/words";
import { t } from "@/i18n";
import { ColourBar } from "@/map/ColourBar";
import { measureTitle } from "@/map/names";
import { sampleRoute, sampleSigns, useSampleLand } from "@/map/sample-scene";
import { useScreen, useSeen } from "@/map/use-screen";
import { Choice } from "@/ui/controls";
import { useLocale } from "@/use-locale";

/** The line coloured by what happened on it. Each part of the scale finds its places on the map. */
export function Measures() {
  const lang = useLocale();
  const { resolvedTheme } = useTheme();
  const canvas = useRef<HTMLCanvasElement>(null);
  const near = useSeen(canvas);
  const land = useSampleLand(near);
  const { route } = sampleRoute();
  const [measure, setMeasure] = useState<Measure>("slope");
  const [focus, setFocus] = useState<number | null>(null);
  const text = useMemo(() => wordsFor(lang, "km", "pace"), [lang]);
  const scene = useMemo(
    () => makeScene({ route, land, look: { ...startLook, sheet: resolvedTheme === "dark" ? "Night hike" : "Meadow", tilt: 1.04, turn: -0.62, camera: "whole", colour: measure, weight: 11 }, signs: sampleSigns(land), words: text }),
    [route, land, resolvedTheme, measure, text],
  );
  useScreen(
    canvas,
    ({ width, height, dpr }) => {
      if (!land) return null;
      const small = width / dpr < 700;
      const [side, above, below] = small ? [24, 44, 34] : [90, 62, 46];
      return { scene, tick: { ...quiet, metres: route.length }, as: { box: { x: side * dpr, y: above * dpr, width: width - side * 2 * dpr, height: height - (above + below) * dpr }, unit: (small ? 0.68 : 0.95) * dpr }, focus, marker: false };
    },
    { active: near },
  );
  return (
    <section className="hurt">
      <div className="hurt-head">
        <h2>See where it hurt</h2>
        <Choice
          label={t("Colour the line by")}
          value={measure}
          options={measures.map((one) => ({ value: one, text: measureTitle(one, "pace") }))}
          onChange={(next) => {
            setMeasure(next);
            setFocus(null);
          }}
        />
      </div>
      <canvas ref={canvas} role="img" aria-label={t("Relief map with the route coloured by {measure}", { measure: measureTitle(measure, "pace") })} />
      {scene.scale && <ColourBar scale={scene.scale} route={route} words={text} focus={focus} onFocus={setFocus} />}
    </section>
  );
}
