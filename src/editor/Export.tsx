"use client";
import { ChevronDown, ChevronUp, Download, ImageDown, LoaderCircle, X } from "lucide-react";
import { useEffect, useState } from "react";
import { type Container, containersFor, recordable } from "@/engine/film/encode";
import { plural, t } from "@/i18n";
import { SendMenu } from "@/kit";
import { Choice, Trail } from "@/ui/controls";
import { heights, pixelsFor, type Size } from "./film-size";
import { type Output, papers } from "./output";
import type { Desk } from "./panels/shared";
import { limits, ratioOf } from "./project";
import type { Work } from "./use-saving";

type Props = Desk & {
  output: Output;
  onOutput: (patch: Partial<Output>) => void;
  /** The file that is being made, if there is one. */
  work: Work | null;
  onSave: () => void;
  onFrame: () => void;
  /** Makes the picture on the stage for another app. */
  makeFrame: () => Promise<File[]>;
  onCancel: () => void;
};

/** Which formats this browser can write in this size, or null while it is being asked. */
function useContainers(width: number, height: number, fps: number): readonly Container[] | null {
  const [able, setAble] = useState<readonly Container[] | null>(null);
  useEffect(() => {
    let active = true;
    containersFor({ width, height, fps }).then((found) => {
      if (active) setAble(found);
    });
    return () => {
      active = false;
    };
  }, [width, height, fps]);
  return able;
}

/** Length, size, format, and the one button all this is about. Always at the same place. */
export function Export({ project, made, edit, output, onOutput, work, onSave, onFrame, makeFrame, onCancel }: Props) {
  const { as, seconds } = project;
  const { clock, placed, words, scene } = made;
  const [open, setOpen] = useState(false);
  const film = as === "film";
  const { width, height } = pixelsFor(output.size, ratioOf(project));
  const able = useContainers(width, height, output.fps);
  const container = able?.length && !able.includes(output.container) ? able[0] : output.container;
  // Without an encoder the film is played once and recorded, in whatever this browser records.
  const slow = able !== null && !able.length;
  const never = slow && !recordable();
  const shown = placed.filter(({ metres, photo }) => metres !== null && photo).length;
  const [wide, tall] = project.paper === "portrait" ? papers[output.paper] : [papers[output.paper][1], papers[output.paper][0]];
  const total = clock ? words.time(clock.total) : "–";
  const summary = film ? [total, output.size, slow ? "" : container.toUpperCase()].filter(Boolean) : [output.kind === "png" ? output.paper : "", output.kind.toUpperCase()].filter(Boolean);
  const busy = work !== null;
  // A single picture is there in a moment. Only its own button shows that it is on its way.
  const long = work?.what === "frame" ? null : work;

  return (
    <section className={open ? "export open" : "export"} aria-label={t("Export")}>
      <button type="button" className="export-summary" aria-expanded={open} aria-controls="export-options" onClick={() => setOpen(!open)}>
        <span className="export-facts figure" data-user-content="">
          {summary.map((fact, index) => (
            <span key={["first", "second", "third"][index]}>{fact}</span>
          ))}
        </span>
        {open ? <ChevronDown size={18} strokeWidth={2.2} aria-hidden="true" /> : <ChevronUp size={18} strokeWidth={2.2} aria-hidden="true" />}
      </button>
      <div id="export-options" className="export-options">
        {film ? (
          <>
            <Trail
              label={t("Duration")}
              value={seconds}
              min={limits.seconds[0]}
              max={limits.seconds[1]}
              unit={t("s")}
              disabled={busy}
              onChange={(value) => edit({ seconds: value }, "seconds")}
              hint={
                shown && clock ? (
                  <span data-user-content="">{plural(shown, "With {count} photo it runs for {total}.", "With {count} photos it runs for {total}.", { total })}</span>
                ) : undefined
              }
            />
            <div className="export-row">
              <label className="field">
                {t("Size")}
                <select data-user-content="" value={output.size} disabled={busy} onChange={(event) => onOutput({ size: event.target.value as Size })}>
                  {(Object.keys(heights) as Size[]).map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {t("Format")}
                <select data-user-content="" value={slow ? "own" : container} disabled={busy || slow} onChange={(event) => onOutput({ container: event.target.value as Container })}>
                  {slow ? (
                    <option value="own">{t("Whatever this browser records")}</option>
                  ) : (
                    (["mp4", "webm"] as const).map((one) => (
                      <option key={one} value={one} disabled={able !== null && !able.includes(one)}>
                        {one === "mp4" ? "MP4" : "WebM"}
                      </option>
                    ))
                  )}
                </select>
              </label>
              <label className="field">
                {t("Frame rate")}
                <select data-user-content="" value={output.fps} disabled={busy} onChange={(event) => onOutput({ fps: event.target.value === "60" ? 60 : 30 })}>
                  <option value={30}>{t("{count} fps", { count: words.number(30) })}</option>
                  <option value={60}>{t("{count} fps", { count: words.number(60) })}</option>
                </select>
              </label>
            </div>
            {never ? (
              <p className="hint alarm">This browser cannot write videos. The poster and single pictures work.</p>
            ) : slow ? (
              <p className="hint">This browser records the video while it plays, so it takes as long as the video. Keep the tab visible.</p>
            ) : null}
          </>
        ) : (
          <div className="export-row two">
            <Choice label={t("Format")} value={output.kind} options={[{ value: "png", text: "PNG" }, { value: "svg", text: "SVG" }]} onChange={(kind) => onOutput({ kind })} />
            {output.kind === "png" ? (
              <Choice label={t("Paper")} value={output.paper} options={(Object.keys(papers) as Output["paper"][]).map((paper) => ({ value: paper, text: paper }))} onChange={(paper) => onOutput({ paper })} />
            ) : (
              <p className="hint">Lines and words instead of pixels, sharp on paper of any size.</p>
            )}
          </div>
        )}
      </div>
      <div className="export-go">
        {long ? (
          <div className="progress">
            <div className="progress-line" role="progressbar" aria-label={long.what === "film" ? t("Saving the video") : t("Saving the poster")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(long.share * 100)} style={{ "--at": `${long.share * 100}%` } as React.CSSProperties} />
            <span className="figure" data-user-content="">
              {words.percent(long.share)}
            </span>
            <button type="button" className="plain" onClick={onCancel}>
              <X size={18} strokeWidth={2.2} aria-hidden="true" />
              Cancel
            </button>
          </div>
        ) : (
          <button type="button" className="board" disabled={!scene || busy || (film && never)} onClick={onSave}>
            <Download size={20} strokeWidth={2.2} aria-hidden="true" />
            {film ? "Save video" : "Save poster"}
          </button>
        )}
        <p className="export-pixels figure" data-user-content="">
          {film ? t("{width} × {height} pixels", { width: words.number(width), height: words.number(height) }) : output.kind === "png" ? t("{width} × {height} pixels", { width: words.number(wide), height: words.number(tall) }) : ""}
        </p>
      </div>
      <div className="export-more">
        {film && (
          <button type="button" className="plain bare" disabled={!scene || busy} onClick={onFrame}>
            {work?.what === "frame" ? <LoaderCircle className="turning" size={18} strokeWidth={2} aria-hidden="true" /> : <ImageDown size={18} strokeWidth={2} aria-hidden="true" />}
            Save frame as PNG
          </button>
        )}
        <SendMenu like={{ name: "route.png", type: "image/png" }} make={makeFrame} className="plain bare" disabled={!scene || busy} />
      </div>
    </section>
  );
}
