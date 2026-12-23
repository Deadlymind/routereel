import { plural, rtl, t } from "@/i18n";
import type { Path, Settings } from "./route";

// An absent text field follows the language. Even an empty edit is intentional.
export type Options = Omit<Settings, "title" | "activity"> &
  Partial<Pick<Settings, "title" | "activity">>;

export const defaults: Options = {
  theme: "Lagoon",
  unit: "km",
  stroke: 8,
  terrain: true,
  ahead: true,
  profile: true,
};

export function settings(options: Options, sample: boolean): Settings {
  return {
    ...options,
    title: options.title ?? (sample ? t("The ridge loop") : t("My route")),
    activity: options.activity ?? (sample ? t("Trail run") : ""),
  };
}

// Prepare all recording labels together. Frames in a single video should
// never mix languages, even if the language menu changes during capture.
export function routeText(lang: string, path: Path, unit: Settings["unit"]) {
  const imperial = unit === "mi";
  const number = new Intl.NumberFormat(lang, { useGrouping: false });
  const percent = new Intl.NumberFormat(lang, { style: "percent" });
  const secondUnit = (["en", "ja", "ko", "zh"].includes(lang) ? "" : " ") + t("s");
  const rightToLeft = rtl();
  const unitDisplay =
    imperial && ["ja", "ko", "id", "pl", "ru", "uk"].includes(lang)
      ? "long"
      : lang === "ar"
        ? "narrow"
        : "short";
  const distanceFormat = new Intl.NumberFormat(lang, {
    style: "unit",
    unit: imperial ? "mile" : "kilometer",
    unitDisplay,
    useGrouping: false,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const heightFormat = new Intl.NumberFormat(lang, {
    style: "unit",
    unit: imperial ? "foot" : "meter",
    unitDisplay,
    useGrouping: false,
    maximumFractionDigits: 0,
  });
  const distance = (meters: number) =>
    distanceFormat.format(meters / (imperial ? 1609.344 : 1000));
  const height = (meters: number) => {
    const value = Math.round(meters * (imperial ? 3.28084 : 1)) || 0;
    const formatted = heightFormat.format(value);
    // Some unit forms omit the numeral (e.g. one foot in Arabic).
    return /\p{N}/u.test(formatted)
      ? formatted
      : number.format(value) + " " + heightFormat.format(Math.abs(value));
  };
  const position = (current: number, total: number) => {
    const fraction = number.format(current) + " / " + number.format(total);
    return rightToLeft ? "\u2066" + fraction + "\u2069" : fraction;
  };
  const points = (count: number) =>
    plural(count, "{count} point", "{count} points").replace(
      String(count),
      number.format(count),
    );
  return {
    rtl: rightToLeft,
    position,
    points,
    number: number.format,
    seconds: (value: number) => number.format(value) + secondUnit,
    distance,
    height,
    total: t("TOTAL {distance}", { distance: distance(path.total) }),
    ascent: t("ASCENT +{height}", { height: height(path.climb) }),
    completion: Array.from({ length: 101 }, (_, i) =>
      t("{percent} COMPLETE", { percent: percent.format(i / 100) }),
    ),
  };
}

export type RouteText = ReturnType<typeof routeText>;
