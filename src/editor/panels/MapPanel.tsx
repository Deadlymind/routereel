"use client";
import { Dices } from "lucide-react";
import { inksOf, type Measure, measures, valuesOf } from "@/engine/colour";
import { metresPerFoot } from "@/engine/numbers";
import { type SheetName, sheetNames } from "@/engine/sheets";
import { t } from "@/i18n";
import { ColourBar, factsOf } from "@/map/ColourBar";
import { measureTitle, sheetTitle } from "@/map/names";
import { Check, Choice, keepArrows, Trail } from "@/ui/controls";
import { Swatch } from "@/ui/Swatch";
import { limits } from "../project";
import type { Desk } from "./shared";

type Props = Desk & { focus: number | null; onFocus: (step: number | null) => void };
const degrees = 180 / Math.PI;
/** How far the map leans when "Relief" is chosen. */
const relief = 0.9;
const lacks: Record<Measure, () => string> = {
  slope: () => t("This file has no heights."),
  height: () => t("This file has no heights."),
  speed: () => t("This file has no times."),
  heart: () => t("This file has no heart rate."),
};

/** The five colours of a measure side by side, or the one colour of the map. */
function Strip({ colours }: { colours: readonly string[] }) {
  return (
    <span className="strip" aria-hidden="true">
      {colours.map((colour) => (
        <span key={colour} style={{ background: colour }} />
      ))}
    </span>
  );
}

export function MapPanel({ project, made, edit, paint, focus, onFocus }: Props) {
  const { look, tempo, sample, water } = project;
  const { route, known, words, land, scene } = made;
  const high = land ? Math.floor(land.high) : 0;
  const low = land ? Math.ceil(land.low) : 0;
  const imperial = words.units === "mi";
  const scale = imperial ? 1 / metresPerFoot : 1;
  const ways: (Measure | "plain")[] = ["plain", ...measures];
  const noHeights = known && !known.z ? t("This file has no heights.") : undefined;
  return (
    <>
      <section className="part">
        <h2 id="map-colours">Map colours</h2>
        <div className="sheets" role="radiogroup" aria-labelledby="map-colours">
          {sheetNames.map((name: SheetName) => (
            <label key={name}>
              <input type="radio" name="sheet" checked={look.sheet === name} onKeyDown={keepArrows} onChange={() => paint({ sheet: name })} />
              <Swatch sheet={name} />
              <span>{sheetTitle(name)}</span>
            </label>
          ))}
        </div>
      </section>
      <section className="part">
        <h2>View</h2>
        <Choice label={t("Map")} quiet value={look.tilt < 0.1 ? "flat" : "relief"} options={[{ value: "flat", text: t("Flat") }, { value: "relief", text: t("Relief") }]} onChange={(next) => paint(next === "flat" ? { tilt: 0, turn: 0 } : { tilt: relief })} />
        <Trail label={t("Lean")} value={look.tilt * degrees} min={0} max={64} unit="°" onChange={(value) => paint({ tilt: value / degrees }, "tilt")} />
        <Trail label={t("Turn")} value={look.turn * degrees} min={-180} max={180} unit="°" onChange={(value) => paint({ turn: value / degrees }, "turn")} hint={t("Or drag the map itself.")} />
        <Choice
          label={t("Camera")}
          value={look.camera}
          options={[
            { value: "follow", text: t("Follows the marker") },
            { value: "whole", text: t("Shows the whole route") },
          ]}
          onChange={(camera) => paint({ camera })}
        />
        {look.camera === "follow" && <Trail label={t("Closeness")} value={look.zoom} min={limits.zoom[0]} max={limits.zoom[1]} step={0.1} unit="×" onChange={(zoom) => paint({ zoom }, "zoom")} />}
      </section>
      <section className="part">
        <h2 id="line-colours">Line</h2>
        <div className="ways" role="radiogroup" aria-labelledby="line-colours">
          {ways.map((way) => {
            const missing = way !== "plain" && known !== null && !valuesOf(known, way);
            return (
              <label key={way} title={missing ? lacks[way]() : undefined}>
                <input
                  type="radio"
                  name="way"
                  checked={look.colour === way}
                  disabled={missing}
                  onKeyDown={keepArrows}
                  onChange={() => {
                    paint({ colour: way });
                    onFocus(null);
                  }}
                />
                <Strip colours={way === "plain" ? [scene?.sheet.route ?? "#cc3b22"] : inksOf(way, scene?.sheet.dark ?? false)} />
                <span>{way === "plain" ? t("One colour") : measureTitle(way, tempo)}</span>
                {missing && <small>{lacks[way]()}</small>}
              </label>
            );
          })}
        </div>
        {scene?.scale && route && (
          <>
            <ColourBar small scale={scene.scale} route={route} words={words} focus={focus} onFocus={onFocus} />
            {focus === null ? (
              <p className="hint">Press a colour to find its places on the map.</p>
            ) : (
              <p className="hint" data-user-content="">
                {factsOf(scene.scale, route, words, focus).join(", ")}
              </p>
            )}
            <Check checked={look.legend} onChange={(legend) => paint({ legend })}>
              Show the legend in the picture
            </Check>
          </>
        )}
        <Trail label={t("Line weight")} value={look.weight} min={limits.weight[0]} max={limits.weight[1]} onChange={(weight) => paint({ weight }, "weight")} />
        <Check checked={look.ahead} onChange={(ahead) => paint({ ahead })}>
          Show trail ahead
        </Check>
      </section>
      <section className="part">
        <h2>On the map</h2>
        <Check checked={look.lines && !noHeights} disabled={Boolean(noHeights)} hint={noHeights} onChange={(lines) => paint({ lines })}>
          Contour lines
        </Check>
        <Check checked={look.places} onChange={(places) => paint({ places })} hint={project.file.stops.length ? undefined : t("This file names no places.")} disabled={!project.file.stops.length}>
          Place names
        </Check>
        <Check checked={look.marks} onChange={(marks) => paint({ marks })}>
          {imperial ? "Mile marks" : "Kilometre marks"}
        </Check>
        <Check checked={look.profile && !noHeights} disabled={Boolean(noHeights)} hint={noHeights} onChange={(profile) => paint({ profile })}>
          Elevation profile
        </Check>
      </section>
      {!sample && land && (
        <section className="part">
          <h2>Land beside the route</h2>
          <p className="hint">Your file knows the heights along the way and nothing about the land next to it. What you see there is worked out from your heights. It is a guess, not a map.</p>
          <button type="button" className="plain" onClick={() => edit({ seed: Math.floor(Math.random() * 9973) })}>
            <Dices size={18} strokeWidth={2} aria-hidden="true" />
            Guess again
          </button>
          <Check checked={water !== null} onChange={(on) => edit({ water: on ? Math.round(low + (high - low) * 0.12) : null })}>
            Water in the valleys
          </Check>
          {water !== null && <Trail label={t("Water up to")} value={water * scale} min={Math.floor(low * scale)} max={Math.max(Math.floor(low * scale) + 1, Math.floor((low + (high - low) * 0.6) * scale))} unit={words.height(100).unit} onChange={(value) => edit({ water: value / scale }, "water")} />}
        </section>
      )}
    </>
  );
}
