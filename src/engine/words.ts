// Numbers and units as each language writes them. Made once for a whole video,
// so that no recording changes its language in the middle.
import { rtl, t } from "@/i18n";
import type { Tempo, Units } from "./colour";
import { clamp } from "./numbers";

/** A number and its unit, apart from each other because they are drawn in two sizes. */
export type Reading = { readonly value: string; readonly unit: string };

export type Words = {
  readonly lang: string;
  readonly rtl: boolean;
  readonly units: Units;
  readonly tempo: Tempo;
  number(value: number, digits?: number): string;
  percent(share: number, digits?: number): string;
  distance(metres: number, digits?: number): Reading;
  /** Metres or feet, for lengths too short for kilometres. */
  short(metres: number): Reading;
  height(metres: number): Reading;
  /** Pace or speed, whichever was chosen. */
  tempoOf(metresPerSecond: number): Reading;
  heart(beats: number): Reading;
  /** 1:05:09, or 5:09 below one hour. */
  time(seconds: number): string;
  /** Both parts as one text. */
  join(reading: Reading): string;
};

export function wordsFor(lang: string, units: Units, tempo: Tempo): Words {
  const imperial = units === "mi";
  // Short names of imperial units are missing or unclear in some languages.
  const unitDisplay: "long" | "narrow" | "short" = imperial && ["ja", "ko", "id", "pl", "ru", "uk"].includes(lang) ? "long" : lang === "ar" ? "narrow" : "short";
  const plain = new Map<number, Intl.NumberFormat>();
  const number = (value: number, digits = 0) => {
    let format = plain.get(digits);
    if (!format) {
      format = new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
      plain.set(digits, format);
    }
    // No "-0".
    return format.format(Math.abs(value) < 0.5 / 10 ** digits ? 0 : value);
  };
  const reader = (unit: string, display = unitDisplay) => {
    const name = (of: number): string =>
      new Intl.NumberFormat(lang, { style: "unit", unit, unitDisplay: display })
        .formatToParts(of)
        .filter((part) => part.type === "unit")
        .map((part) => part.value.trim())
        .join(" ");
    const names = new Map<string, string>();
    const rules = new Intl.PluralRules(lang);
    return (shown: number, digits: number): Reading => {
      const key = rules.select(Math.abs(Number(shown.toFixed(digits))));
      let known = names.get(key);
      if (known === undefined) {
        // Some languages leave the number out for one or two, or write it as a word.
        known = name(Math.abs(shown)) || name(11);
        names.set(key, known);
      }
      return { value: number(shown, digits), unit: known };
    };
  };
  const far = reader(imperial ? "mile" : "kilometer");
  const tall = reader(imperial ? "foot" : "meter");
  const joined = lang === "ar" ? "narrow" : "short";
  const fast = reader(imperial ? "mile-per-hour" : "kilometer-per-hour", joined);
  const slow = reader(imperial ? "minute-per-mile" : "minute-per-kilometer", joined);
  const two = new Intl.NumberFormat(lang, { minimumIntegerDigits: 2, useGrouping: false });
  const one = new Intl.NumberFormat(lang, { useGrouping: false });
  const time = (seconds: number) => {
    const whole = Math.max(0, Math.round(seconds));
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor(whole / 60) % 60;
    return hours ? `${one.format(hours)}:${two.format(minutes)}:${two.format(whole % 60)}` : `${one.format(minutes)}:${two.format(whole % 60)}`;
  };
  const shares = new Map<number, Intl.NumberFormat>();
  return {
    lang,
    rtl: rtl(),
    units,
    tempo,
    number,
    percent(share, digits = 0) {
      let format = shares.get(digits);
      if (!format) {
        format = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: digits });
        shares.set(digits, format);
      }
      return format.format(Math.abs(share) < 0.005 / 10 ** digits ? 0 : share);
    },
    distance: (metres, digits = 2) => far(metres / (imperial ? 1609.344 : 1000), digits),
    short: (metres) => tall(metres / (imperial ? 0.3048 : 1), 0),
    height: (metres) => tall(metres / (imperial ? 0.3048 : 1), 0),
    tempoOf(speed) {
      if (tempo === "speed") return fast((speed * 3600) / (imperial ? 1609.344 : 1000), 1);
      const seconds = (imperial ? 1609.344 : 1000) / Math.max(0.05, speed);
      const { unit } = slow(5, 0);
      // Somebody who stands still has no pace.
      return { value: speed < 0.28 ? "–" : time(clamp(seconds, 0, 5999)), unit };
    },
    heart: (beats) => ({ value: number(beats), unit: t("bpm") }),
    time,
    join: ({ value, unit }) => (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}%]/u.test(unit) ? value + unit : `${value} ${unit}`),
  };
}
