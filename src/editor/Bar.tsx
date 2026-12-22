"use client";
import { FolderOpen, Redo2, Undo2 } from "lucide-react";
import { t } from "@/i18n";
import { Choice } from "@/ui/controls";
import type { Desk } from "./panels/shared";
import { type Paper, type Project, type Shape, shapes } from "./project";

type Props = Pick<Desk, "project" | "edit"> & {
  onOpen: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** What to say about keeping the work, or null while there is nothing to keep. */
  kept: keyof typeof keeping | null;
};

const keeping = { yes: "Kept in this browser", soon: "Saving your work", refused: "This browser keeps nothing. Save before you leave." };

/** A small frame of the shape it stands for. */
function Outline({ ratio }: { ratio: number }) {
  const width = ratio >= 1 ? 15 : 15 * ratio;
  const height = ratio >= 1 ? 15 / ratio : 15;
  return (
    <svg width="17" height="17" viewBox="0 0 17 17" aria-hidden="true" focusable="false">
      <rect x={8.5 - width / 2} y={8.5 - height / 2} width={width} height={height} fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

const sheetsOfPaper: readonly { value: Paper; ratio: number }[] = [
  { value: "portrait", ratio: 0.707 },
  { value: "landscape", ratio: 1.414 },
];

export function Bar({ project, edit, onOpen, undo, redo, canUndo, canRedo, kept }: Props) {
  const { sample, name, as, shape, paper } = project;
  return (
    <div className="bar" data-invite={sample || undefined}>
      <div className="bar-file">
        <button type="button" className="plain bar-open" onClick={onOpen}>
          <FolderOpen size={18} strokeWidth={2} aria-hidden="true" />
          Open GPS file
        </button>
        <p className="bar-name">
          <strong data-user-content="" title={sample ? undefined : name}>
            {sample ? t("Sample trail") : name}
          </strong>
          {kept && <small className={kept === "refused" ? "alarm" : undefined}>{keeping[kept]}</small>}
        </p>
      </div>
      <div className="bar-make">
        <Choice<Project["as"]>
          label={t("What to make")}
          quiet
          value={as}
          options={[
            { value: "film", text: t("Video") },
            { value: "poster", text: t("Poster") },
          ]}
          onChange={(next) => edit({ as: next })}
        />
        {as === "film" ? (
          <Choice<Shape>
            label={t("Shape")}
            quiet
            value={shape}
            options={(Object.keys(shapes) as Shape[]).map((one) => ({
              value: one,
              name: { "16:9": t("16:9, for screens"), "1:1": t("1:1, square"), "4:5": t("4:5, for feeds"), "9:16": t("9:16, for phones") }[one],
              text: (
                <>
                  <Outline ratio={shapes[one][0] / shapes[one][1]} />
                  <span className="shape-name">{one}</span>
                </>
              ),
            }))}
            onChange={(next) => edit({ shape: next })}
          />
        ) : (
          <Choice<Paper>
            label={t("Paper")}
            quiet
            value={paper}
            options={sheetsOfPaper.map(({ value, ratio }) => {
              const name = value === "portrait" ? t("Upright") : t("Lying");
              return {
                value,
                name,
                text: (
                  <>
                    <Outline ratio={ratio} />
                    <span className="paper-name">{name}</span>
                  </>
                ),
              };
            })}
            onChange={(next) => edit({ paper: next })}
          />
        )}
      </div>
      <div className="bar-undo">
        <button type="button" className="head-button" onClick={undo} disabled={!canUndo} aria-label={t("Undo")} title={t("Undo")}>
          <Undo2 size={20} strokeWidth={2} aria-hidden="true" />
        </button>
        <button type="button" className="head-button" onClick={redo} disabled={!canRedo} aria-label={t("Redo")} title={t("Redo")}>
          <Redo2 size={20} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
