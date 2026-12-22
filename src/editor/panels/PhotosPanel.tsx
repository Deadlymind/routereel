"use client";
import { ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { farOf } from "@/engine/numbers";
import { pointAt } from "@/engine/route";
import { t } from "@/i18n";
import { Trail } from "@/ui/controls";
import { PhotoView } from "@/ui/PhotoView";
import { limits, type Picture, sampleProject } from "../project";
import type { Desk } from "./shared";

type Props = Desk & { picked: string | null; busy: boolean; onAdd: () => void; onPick: (id: string, metres: number | null) => void; onRemove: (id: string) => void };
const found: Record<Picture["how"], () => string> = {
  place: () => t("Placed by its position"),
  time: () => t("Placed by its time"),
  hand: () => t("Placed by hand"),
};

export function PhotosPanel({ project, made, edit, picked, busy, onAdd, onPick, onRemove }: Props) {
  const { pictures, hold, sample } = project;
  const { placed, route, words } = made;
  const change = (id: string, patch: Partial<Picture>, label: string) => edit((now) => ({ pictures: now.pictures.map((one) => (one.id === id ? { ...one, ...patch } : one)) }), `${label}-${id}`);
  const far = farOf(words.units);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // On a phone this would pull the profile away from under the finger.
    if (picked && window.matchMedia("(min-width: 901px)").matches) list.current?.querySelector(".picked")?.scrollIntoView({ block: "nearest" });
  }, [picked]);
  return (
    <>
      <section className="part">
        <h2>Photos on the way</h2>
        <p className="hint">The marker stops where a photo was taken and shows it. The place comes from the position or the time inside the file. Both are read here and left out of the video.</p>
        <button type="button" className="plain strong" disabled={busy || !route} onClick={onAdd}>
          <ImagePlus size={18} strokeWidth={2} aria-hidden="true" />
          Add photos
        </button>
        {!pictures.length && sample && (
          <button type="button" className="link" onClick={() => edit({ pictures: sampleProject().pictures })}>
            Bring back the photos of the sample
          </button>
        )}
        {pictures.length > 0 && <Trail label={t("Each is shown for")} value={hold} min={limits.hold[0]} max={limits.hold[1]} step={0.1} unit={t("s")} onChange={(value) => edit({ hold: value }, "hold")} />}
      </section>
      {placed.length > 0 && (
        <ul ref={list} className="shots">
          {placed.map(({ picture, photo, metres, caption }) => (
            <li key={picture.id} className={picked === picture.id ? "shot picked" : "shot"}>
              <button type="button" className="shot-view" data-user-content="" onClick={() => onPick(picture.id, metres)} aria-label={t("Go to the photo {name}", { name: caption })} disabled={metres === null}>
                {photo ? <PhotoView photo={photo} size={144} /> : <span className="photo-view" />}
              </button>
              <div className="shot-words">
                <label className="field">
                  <span className="away">{t("Caption")}</span>
                  <input type="text" data-user-content="" value={caption} maxLength={60} placeholder={t("Caption")} autoComplete="off" onChange={(event) => change(picture.id, { caption: event.target.value }, "caption")} onFocus={() => metres !== null && picked !== picture.id && onPick(picture.id, metres)} />
                </label>
                {metres === null || !route ? (
                  <p className="hint alarm">It was taken in the hidden part, so it is not shown.</p>
                ) : (
                  <Trail
                    label={t("Place")}
                    value={metres / far}
                    min={0}
                    max={Math.max(0.01, Math.floor((route.length / far) * 100) / 100)}
                    step={0.01}
                    unit={words.distance(1000).unit}
                    onChange={(value) => {
                      const at = Math.min(route.length, value * far);
                      change(picture.id, { point: pointAt(route, at), how: "hand" }, "place");
                      onPick(picture.id, at);
                    }}
                  />
                )}
                <div className="part-row">
                  <small className="hint" data-user-content="">
                    {found[picture.how]()}
                  </small>
                  <button type="button" className="plain bare" aria-label={t("Remove the photo {name}", { name: caption })} onClick={() => onRemove(picture.id)}>
                    <Trash2 size={18} strokeWidth={2} aria-hidden="true" />
                    {t("Remove")}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
