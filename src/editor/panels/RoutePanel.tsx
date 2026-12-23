"use client";
import { Dices, FileDown, FolderOpen } from "lucide-react";
import { useMemo } from "react";
import type { Rhythm } from "@/engine/clock";
import type { Tempo, Units } from "@/engine/colour";
import { metresPerFoot } from "@/engine/numbers";
import { type Choice as Option, choices } from "@/engine/track";
import { plural, t } from "@/i18n";
import { sampleName } from "@/map/sample-scene";
import { Check, Choice, Trail } from "@/ui/controls";
import { limits, switched } from "../project";
import type { Desk } from "./shared";

type Props = Desk & { onOpen: () => void; onSample: () => void; onReverse: (reverse: boolean) => void; onSaveRoute: () => void };

export function RoutePanel({ project, made, edit, onOpen, onSample, onReverse, onSaveRoute }: Props) {
  const { file, sample, hide, radius, reverse, units, tempo, rhythm } = project;
  const { words, route, known, track, cutting } = made;
  const all = useMemo(() => choices(file), [file]);
  const describe = ({ track: index, piece, points }: Option): string => {
    const name = (sample ? sampleName(file.tracks[index].name) : file.tracks[index].name) || t("Track {number}", { number: index + 1 });
    const size = plural(points, "{count} point", "{count} points").replace(String(points), words.number(points));
    return piece === null ? `${name} (${size})` : `${t("{name}, part {number}", { name, number: piece + 1 })} (${size})`;
  };
  const kept = cutting.hidden.reduce((sum, [from, to]) => sum + to - from, 0);
  const imperial = units === "mi";
  const facts: [string, string][] = route
    ? [
        [t("Distance"), words.join(words.distance(route.length))],
        ...(route.ascent === null || route.high === null
          ? []
          : ([
              [t("Ascent"), words.join(words.height(route.ascent))],
              [t("High point"), words.join(words.height(route.high))],
            ] as [string, string][])),
        ...(route.duration
          ? ([
              [t("Time"), words.time(route.duration)],
              [tempo === "pace" ? t("Average pace") : t("Average speed"), words.join(words.tempoOf(route.length / route.duration))],
            ] as [string, string][])
          : []),
        [t("Track points"), words.number(track.lat.length)],
      ]
    : [];
  return (
    <>
      {sample && (
        <section className="part call">
          <h2>This hike never happened</h2>
          <p>The mountain is made up, the film is real. Open a file of your own, and it takes this one’s place.</p>
          <button type="button" className="plain strong" onClick={onOpen}>
            <FolderOpen size={18} strokeWidth={2} aria-hidden="true" />
            Open GPS file
          </button>
          <small className="hint">GPX, TCX, FIT, KML or GeoJSON, also zipped, up to 25 MB</small>
        </section>
      )}
      <section className="part">
        <h2>Private start and finish</h2>
        <Check checked={hide} onChange={(next) => edit({ hide: next })}>
          Hide where the route begins and ends
        </Check>
        <Trail
          label={t("Hidden within")}
          value={imperial ? radius / metresPerFoot : radius}
          min={imperial ? 150 : limits.radius[0]}
          max={imperial ? 6500 : limits.radius[1]}
          step={imperial ? 50 : 10}
          unit={words.short(radius).unit}
          disabled={!hide}
          onChange={(value) => edit({ radius: imperial ? value * metresPerFoot : value }, "radius")}
        />
        {hide ? (
          <>
            <p className="hint" data-user-content="">
              {t("{hidden} are kept back from the video, the poster and the saved route.", { hidden: words.join(words.distance(kept)) })}
            </p>
            <div className="part-row">
              <p className="hint">Each circle sits a little off centre, so its middle does not point to your door.</p>
              <button type="button" className="plain" onClick={() => edit({ chance: Math.random() })}>
                <Dices size={18} strokeWidth={2} aria-hidden="true" />
                Move circles
              </button>
            </div>
          </>
        ) : (
          <p className="hint alarm">Everybody who sees the video can see where this route begins and ends.</p>
        )}
      </section>
      <section className="part">
        <h2>Route details</h2>
        {all.length > 1 && (
          <label className="field">
            {t("Track")}
            <select
              data-user-content=""
              value={all.findIndex((one) => one.track === project.track && one.piece === project.piece)}
              onChange={(event) => {
                const next = all[Number(event.target.value)];
                edit((now) => switched(now, next.track, next.piece));
              }}
            >
              {all.map((one, index) => (
                <option key={`${one.track}-${one.piece ?? "all"}`} value={index}>
                  {describe(one)}
                </option>
              ))}
            </select>
          </label>
        )}
        {facts.length > 0 && (
          <dl className="facts" data-user-content="">
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {hide && route && <p className="hint">Only the part that is shown counts.</p>}
        <Check checked={reverse} onChange={onReverse}>
          Reverse direction
        </Check>
        <Choice<Units> label={t("Units")} value={units} options={[{ value: "km", text: t("km / m") }, { value: "mi", text: t("mi / ft") }]} onChange={(next) => edit({ units: next })} />
        <Choice<Tempo> label={t("How fast, written as")} value={tempo} options={[{ value: "pace", text: t("Pace"), disabled: !known?.duration }, { value: "speed", text: t("Speed"), disabled: !known?.duration }]} onChange={(next) => edit({ tempo: next })} />
        <Choice<Rhythm>
          label={t("The marker walks")}
          value={known?.duration ? rhythm : "even"}
          options={[
            { value: "even", text: t("evenly") },
            { value: "real", text: t("as recorded"), disabled: !known?.duration },
          ]}
          onChange={(next) => edit({ rhythm: next })}
        />
        {known && !known.duration && <p className="hint">This file has no times, so there is no pace to show.</p>}
      </section>
      <section className="part">
        <h2>Pass the route on</h2>
        <button type="button" className="plain" disabled={!route} onClick={onSaveRoute}>
          <FileDown size={18} strokeWidth={2} aria-hidden="true" />
          Save route as GPX
        </button>
        <p className="hint">{hide ? t("Without the hidden start and finish.") : t("With the start and the finish, because they are not hidden.")}</p>
        {!sample && (
          <button type="button" className="link" onClick={onSample}>
            Show the sample route
          </button>
        )}
      </section>
    </>
  );
}
