"use client";
import { Dog, FolderOpen, X } from "lucide-react";
import { t } from "@/i18n";
import { limits } from "../project";
import type { Desk } from "./shared";

type Props = Desk & { busy: boolean; onOpen: () => void; onDog: () => void };

export function RacePanel({ project, made, edit, busy, onOpen, onDog }: Props) {
  const { rival, sample, you } = project;
  const { route, rival: other, words, scene } = made;
  const names = scene?.rival?.names ?? [you ?? t("You"), rival?.name ?? t("The other one")];
  if (!rival) {
    return (
      <section className="part">
        <h2>Two tracks, one start</h2>
        <p className="hint">Open a second recording of the same tour: a friend’s, or your own from last year. Both markers set off together, the video shows who is ahead and by how much, and the poster lists both times.</p>
        <button type="button" className="plain strong" disabled={busy || !route} onClick={onOpen}>
          <FolderOpen size={18} strokeWidth={2} aria-hidden="true" />
          Open a second track
        </button>
        {sample && (
          <button type="button" className="plain" onClick={onDog}>
            <Dog size={18} strokeWidth={2} aria-hidden="true" />
            Race the shepherd’s dog
          </button>
        )}
      </section>
    );
  }
  const time = (seconds: number | null | undefined) => (seconds ? words.time(seconds) : "–");
  /** Seconds the second one needs longer than the first. */
  const gap = route?.duration && other?.duration ? other.duration - route.duration : null;
  return (
    <section className="part">
      <h2>Two tracks, one start</h2>
      <label className="field runner" style={{ "--runner": scene?.sheet.route } as React.CSSProperties}>
        {t("Name of the first track")}
        <input type="text" data-user-content="" value={names[0]} maxLength={limits.runner} autoComplete="off" onChange={(event) => edit({ you: event.target.value }, "you")} />
      </label>
      <label className="field runner" style={{ "--runner": scene?.sheet.rival } as React.CSSProperties}>
        {t("Name of the second track")}
        <input type="text" data-user-content="" value={names[1]} maxLength={limits.runner} autoComplete="off" onChange={(event) => edit((now) => ({ rival: now.rival && { ...now.rival, name: event.target.value } }), "rival")} />
      </label>
      <table className="race" data-user-content="">
        <thead>
          <tr>
            <td />
            <th scope="col">{t("Distance")}</th>
            <th scope="col">{t("Time")}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{names[0]}</th>
            <td>{route ? words.join(words.distance(route.length)) : "–"}</td>
            <td>{time(route?.duration)}</td>
          </tr>
          <tr>
            <th scope="row">{names[1]}</th>
            <td>{other ? words.join(words.distance(other.length)) : "–"}</td>
            <td>{time(other?.duration)}</td>
          </tr>
        </tbody>
      </table>
      {!other && <p className="hint alarm">The second track lies completely in the hidden circles, so it is not shown.</p>}
      {gap !== null ? (
        <p className="hint" data-user-content="">
          {Math.abs(gap) < 1 ? t("Both arrive together.") : t("Ahead at the finish: {name}, by {time}.", { name: names[gap > 0 ? 0 : 1], time: words.time(Math.abs(gap)) })}
        </p>
      ) : (
        other && <p className="hint">One of the files has no times, so nobody can win. Both markers walk side by side.</p>
      )}
      <div className="part-row">
        <button type="button" className="plain" disabled={busy} onClick={onOpen}>
          <FolderOpen size={18} strokeWidth={2} aria-hidden="true" />
          Open another
        </button>
        <button type="button" className="plain" onClick={() => edit({ rival: null })}>
          <X size={18} strokeWidth={2} aria-hidden="true" />
          Stop the race
        </button>
      </div>
    </section>
  );
}
