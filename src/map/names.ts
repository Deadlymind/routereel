import type { Measure, Tempo } from "@/engine/colour";
import type { Figure } from "@/engine/scene";
import type { SheetName } from "@/engine/sheets";
import { t } from "@/i18n";

export const sheetTitle = (sheet: SheetName): string => ({ Meadow: t("Meadow"), "Night hike": t("Night hike"), Glacier: t("Glacier"), Mirage: t("Mirage"), Lagoon: t("Lagoon") })[sheet];
export const measureTitle = (measure: Measure, tempo: Tempo): string => ({ slope: t("Slope"), speed: tempo === "pace" ? t("Pace") : t("Speed"), height: t("Height"), heart: t("Heart rate") })[measure];
export const figureTitle = (figure: Figure, tempo: Tempo): string => ({ distance: t("Distance"), height: t("Height"), tempo: tempo === "pace" ? t("Pace") : t("Speed"), heart: t("Heart rate"), time: t("Time") })[figure];
