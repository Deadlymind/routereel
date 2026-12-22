"use client";
import { Download, LoaderCircle } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { explain } from "@/engine/numbers";
import { makeScene, startLook } from "@/engine/scene";
import { quiet } from "@/engine/screen";
import { wordsFor } from "@/engine/words";
import { t } from "@/i18n";
import { fileName, save, toast } from "@/kit";
import { posterSvg, stillPng } from "@/map/output";
import { sampleRoute, sampleSigns, useSampleLand } from "@/map/sample-scene";
import { useScreen, useSeen } from "@/map/use-screen";
import { useLocale } from "@/use-locale";

/** The still poster, and the two files it can be saved as. */
export function Wall() {
  const lang = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const near = useSeen(canvas);
  const land = useSampleLand(near);
  const { route } = sampleRoute();
  const [busy, setBusy] = useState<"png" | "svg" | null>(null);
  const text = useMemo(() => wordsFor(lang, "km", "pace"), [lang]);
  const scene = useMemo(
    () => land && makeScene({ route, land, look: { ...startLook, sheet: "Mirage", camera: "whole", figures: ["distance", "height", "time"] }, signs: sampleSigns(land), title: t("The ridge loop"), note: t("Trail run"), words: text }),
    [route, land, text],
  );
  useScreen(canvas, () => scene && { scene, tick: quiet, as: "poster" }, { fixed: { width: 1200, height: 1697 }, active: near });

  const take = async (kind: "png" | "svg") => {
    if (!scene || busy) return;
    setBusy(kind);
    try {
      // A4 at 300 dots per inch.
      const blob = kind === "png" ? await stillPng({ scene, width: 2480, height: 3508, as: "poster" }) : await posterSvg(scene, 1000, 1414);
      save(blob, fileName(t("The ridge loop"), kind));
    } catch (problem) {
      toast.error(t(explain(problem, "The picture could not be made. Choose a smaller size.")));
    } finally {
      setBusy(null);
    }
  };
  const symbol = (kind: typeof busy) => (busy === kind ? <LoaderCircle className="turning" size={18} strokeWidth={2} aria-hidden="true" /> : <Download size={18} strokeWidth={2} aria-hidden="true" />);
  return (
    <section className="wall">
      <canvas ref={canvas} width={1200} height={1697} role="img" aria-label={t("Poster of the sample route: the map above, the profile below it, and the name of the tour in large letters")} />
      <div className="wall-words">
        <h2>One for the wall</h2>
        <p>The whole route on one sheet, with the numbers it came to. The PNG has enough pixels for A4 paper. The SVG is made of lines and words, so a print shop can make it as large as the wall.</p>
        <div className="wall-doors">
          <button type="button" className="plain" disabled={!scene || busy !== null} onClick={() => void take("png")}>
            {symbol("png")}
            Save this one as PNG
          </button>
          <button type="button" className="plain" disabled={!scene || busy !== null} onClick={() => void take("svg")}>
            {symbol("svg")}
            Save this one as SVG
          </button>
        </div>
      </div>
    </section>
  );
}
