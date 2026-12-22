"use client";
import { type Figure, figures } from "@/engine/scene";
import { t } from "@/i18n";
import { figureTitle } from "@/map/names";
import { Check } from "@/ui/controls";
import { limits } from "../project";
import type { Desk } from "./shared";

export function TextPanel({ project, made, edit, paint }: Desk) {
  const { look, tempo } = project;
  const { known, title, note } = made;
  const reason = (figure: Figure): string | undefined => {
    if (!known) return undefined;
    if (figure === "height" && !known.z) return t("This file has no heights.");
    if (figure === "heart" && !known.heart) return t("This file has no heart rate.");
    if ((figure === "tempo" || figure === "time") && !known.duration) return t("This file has no times.");
    return undefined;
  };
  return (
    <>
      <section className="part">
        <h2>Words on the picture</h2>
        <label className="field">
          {t("Title")}
          <input type="text" data-user-content="" value={title} maxLength={limits.title} autoComplete="off" onChange={(event) => edit({ title: event.target.value }, "title")} />
        </label>
        <label className="field">
          {t("Line below")}
          <input type="text" data-user-content="" value={note} maxLength={limits.note} autoComplete="off" placeholder={t("Trail run, 14 June")} onChange={(event) => edit({ note: event.target.value }, "note")} />
        </label>
        {(project.title !== null || project.note !== null) && (
          <button type="button" className="link" onClick={() => edit({ title: null, note: null })}>
            Take the name from the file again
          </button>
        )}
      </section>
      <section className="part">
        <h2>Numbers on the picture</h2>
        {figures.map((figure) => {
          const missing = reason(figure);
          return (
            <Check
              key={figure}
              checked={look.figures.includes(figure) && !missing}
              disabled={Boolean(missing)}
              hint={missing}
              // Always in the same order, whichever was chosen last.
              onChange={(on) => paint({ figures: figures.filter((one) => (one === figure ? on : look.figures.includes(one))) })}
            >
              {figureTitle(figure, tempo)}
            </Check>
          );
        })}
        <p className="hint">In the video they count along with the marker. On the poster they show what the whole route came to.</p>
      </section>
    </>
  );
}
