"use client";
import { Pause, Play } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { clockOf } from "@/engine/clock";
import { makeScene, startLook } from "@/engine/scene";
import { type SheetName, sheetNames } from "@/engine/sheets";
import { wordsFor } from "@/engine/words";
import { t } from "@/i18n";
import { sheetTitle } from "@/map/names";
import { samplePrints, sampleRoute, sampleSigns, useSampleLand, useSamplePhotos } from "@/map/sample-scene";
import { useScreen, useSeen } from "@/map/use-screen";
import { useFrames, useStill } from "@/ui/motion";
import { Swatch } from "@/ui/Swatch";
import { useLocale } from "@/use-locale";

const hold = 2.4;
const wide = { width: 1600, height: 900 };
const tall = { width: 900, height: 1600 };

/** The same film in two shapes, side by side and in step, drawn by the same code that makes the video. */
export function Films() {
  const lang = useLocale();
  const still = useStill();
  const name = useId();
  const section = useRef<HTMLElement>(null);
  const first = useRef<HTMLCanvasElement>(null);
  const second = useRef<HTMLCanvasElement>(null);
  const near = useSeen(section);
  const land = useSampleLand(near);
  const photos = useSamplePhotos(near);
  const { route } = sampleRoute();
  const [sheet, setSheet] = useState<SheetName>("Glacier");
  const [wanted, setWanted] = useState<boolean | null>(null);
  // Opens in the middle of the climb, with something to see.
  const [seconds, setSeconds] = useState(4.2);

  const text = useMemo(() => wordsFor(lang, "km", "pace"), [lang]);
  const scene = useMemo(
    () => land && makeScene({ route, land, look: { ...startLook, sheet }, signs: sampleSigns(land), prints: samplePrints(photos ?? [], land, hold), title: t("The ridge loop"), note: t("Trail run"), words: text }),
    [route, land, photos, sheet, text],
  );
  const clock = useMemo(() => clockOf(route, 20, "even", scene?.prints ?? []), [route, scene]);
  const playing = near && scene !== null && (wanted ?? !still);
  useFrames(playing, (step) => setSeconds((now) => (now + step > clock.total + 1.4 ? 0 : now + step)));

  const tick = clock.at(Math.min(seconds, clock.total));
  const show = () => scene && { scene, tick };
  useScreen(first, show, { fixed: wide, active: near });
  useScreen(second, show, { fixed: tall, active: near });

  return (
    <section ref={section} className="films">
      <div className="films-head">
        <h2>And this is the film</h2>
        <p>Wide for a screen, tall for a phone. Photos stop the marker where you took them: the time or place that your camera wrote into the file says where that was.</p>
      </div>
      <div className="films-row">
        <canvas ref={first} className="film wide" {...wide} role="img" aria-label={t("The finished film in the shape of a screen")} />
        <canvas ref={second} className="film tall" {...tall} role="img" aria-label={t("The same film in the shape of a phone")} />
      </div>
      <div className="films-foot">
        <button type="button" className="round" onClick={() => setWanted(!playing)} aria-label={playing ? t("Pause") : t("Play")}>
          {playing ? <Pause size={20} strokeWidth={2.4} aria-hidden="true" /> : <Play size={20} strokeWidth={2.4} aria-hidden="true" />}
        </button>
        <fieldset className="papers">
          <legend>Map colours</legend>
          {sheetNames.map((one) => (
            <label key={one}>
              <input type="radio" name={name} value={one} checked={one === sheet} onChange={() => setSheet(one)} />
              <Swatch sheet={one} />
              <span>{sheetTitle(one)}</span>
            </label>
          ))}
        </fieldset>
      </div>
    </section>
  );
}
