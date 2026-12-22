"use client";
import { useMemo } from "react";
import { converter, type Scale } from "@/engine/colour";
import type { Route } from "@/engine/route";
import type { Words } from "@/engine/words";
import { t } from "@/i18n";
import { measureTitle } from "./names";
import "./colour-bar.css";

/** One border of the scale, written as people read it. */
export function writeLimit({ measure }: Pick<Scale, "measure">, words: Words, value: number): string {
  const { show } = converter(measure, words.units, words.tempo);
  if (measure === "slope") return words.percent(value);
  if (measure === "speed") return words.tempo === "pace" ? words.time(show(value) * 60) : words.number(show(value), show(value) % 1 ? 1 : 0);
  return words.number(show(value));
}

/** From where to where a step goes. */
export function rangeOf(scale: Scale, words: Words, step: number): string {
  const { limits, measure } = scale;
  const unit = measure === "speed" ? words.tempoOf(3).unit : measure === "height" ? words.height(100).unit : measure === "heart" ? words.heart(100).unit : "";
  const write = (value: number, last = true) => {
    const text = writeLimit(scale, words, value);
    return last && unit ? words.join({ value: text, unit }) : text;
  };
  // A slow pace is a large number, so these are named from the other side.
  const pace = measure === "speed" && words.tempo === "pace";
  if (step === 0) return pace ? t("slower than {limit}", { limit: write(limits[0]) }) : t("below {limit}", { limit: write(limits[0]) });
  if (step === limits.length) return pace ? t("faster than {limit}", { limit: write(limits[step - 1]) }) : t("above {limit}", { limit: write(limits[step - 1]) });
  const [from, to] = pace ? [limits[step], limits[step - 1]] : [limits[step - 1], limits[step]];
  return t("{from} to {to}", { from: write(from, false), to: write(to) });
}

/** Seconds spent in every step. */
export function secondsOf(scale: Scale, route: Route): number[] | null {
  if (!route.t) return null;
  const spent = scale.limits.map(() => 0);
  spent.push(0);
  for (let at = 1; at < route.count; at += 1) spent[scale.steps[at - 1]] += route.t[at] - route.t[at - 1];
  return spent;
}

type Props = { scale: Scale; route: Route; words: Words; focus: number | null; onFocus: (step: number | null) => void; small?: boolean };

/** What a step stands for: from where to where, how far and how long. */
export function factsOf(scale: Scale, route: Route, words: Words, step: number, spent = secondsOf(scale, route)): string[] {
  return [rangeOf(scale, words, step), words.join(words.distance(scale.metres[step], 1)), ...(spent ? [words.time(spent[step])] : [])];
}

/** The key to the colours. Every step is as wide as its share of the way, and shows its places when it is pressed. */
export function ColourBar({ scale, route, words, focus, onFocus, small }: Props) {
  const spent = useMemo(() => secondsOf(scale, route), [scale, route]);
  const { measure, limits } = scale;
  const steps = scale.metres.map((metres, step) => {
    const facts = factsOf(scale, route, words, step, spent);
    return (
      <button
        key={scale.colours[step]}
        type="button"
        aria-pressed={focus === step}
        aria-label={small ? facts.join(", ") : undefined}
        disabled={metres <= 0}
        className="colour-step"
        style={{ "--share": Math.max(small ? 0.14 : 0.085, metres / route.length), "--ink": scale.colours[step] } as React.CSSProperties}
        onClick={() => onFocus(focus === step ? null : step)}
      >
        <span className="colour-block" />
        {small ? (
          // Where there is little room, only the borders between the colours are written.
          step < limits.length && (
            <span className="colour-limit figure" data-user-content="">
              {measure === "slope" ? words.number(converter(measure, words.units, words.tempo).show(limits[step])) : writeLimit(scale, words, limits[step])}
            </span>
          )
        ) : (
          <span className="colour-words" data-user-content="">
            <strong>{facts[0]}</strong>
            {facts.slice(1).map((fact, index) => (
              <span key={index ? "time" : "distance"}>{fact}</span>
            ))}
          </span>
        )}
      </button>
    );
  });
  if (!small) return <div className="colour-bar">{steps}</div>;
  // The same key as in the picture: the name, the unit, and the numbers under the borders.
  return (
    <div className="colour-key">
      <p>
        <strong>{measureTitle(measure, words.tempo)}</strong>
        <span data-user-content="">{{ slope: "%", speed: words.tempoOf(3).unit, height: words.height(100).unit, heart: words.heart(100).unit }[measure]}</span>
      </p>
      <div className="colour-bar small">{steps}</div>
    </div>
  );
}
