"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { type Draft, draftName, forgetWork } from "@/editor/entry";
import { t } from "@/i18n";
import { asideOf, earlyOf, readKey, toast, writeKeys } from "@/kit";
import { useLocale } from "@/use-locale";

type Kept = { readonly at: number; readonly version: number; readonly value: Draft };
/** Everything that is kept, and under which name. The newest comes first. */
type Found = readonly (readonly [place: string, kept: Kept])[];
type State = { readonly kind: "asking" | "nothing" | "refused" } | { readonly kind: "work"; readonly found: Found };

/** The work of the last tab, that of another one, and what was changed before either of them had been read. */
const places = [draftName, asideOf(draftName), earlyOf(draftName)];
const look = async (): Promise<Found> => {
  const all = await Promise.all(places.map(async (place) => [place, await readKey<Kept>(place)] as const));
  return all.flatMap(([place, kept]) => (kept?.value?.project ? [[place, kept] as const] : [])).sort(([, one], [, other]) => other.at - one.at);
};

/** What the editor has put aside in this browser at this moment, and the way to get rid of it. */
export function SavedWork() {
  const lang = useLocale();
  const [state, setState] = useState<State>({ kind: "asking" });
  useEffect(() => {
    let active = true;
    const ask = () =>
      look().then(
        (found) => active && setState(found.length ? { kind: "work", found } : { kind: "nothing" }),
        () => active && setState({ kind: "refused" }),
      );
    void ask();
    // Another tab may have gone on working.
    window.addEventListener("focus", ask);
    return () => {
      active = false;
      window.removeEventListener("focus", ask);
    };
  }, []);

  const clear = async () => {
    let found: Found;
    try {
      // Another tab may have kept something since this page was opened. "Undo" brings back that as well.
      found = await look();
      await forgetWork();
    } catch {
      toast.error(t("The saved work could not be cleared. Try again, or delete the data of this site in the settings of your browser."));
      return;
    }
    setState({ kind: "nothing" });
    toast.success(t("The saved work is gone."), {
      action: {
        label: t("Undo"),
        onClick: () => {
          writeKeys(found).then(
            () => setState({ kind: "work", found }),
            () => toast.error(t("This browser does not store anything.")),
          );
        },
      },
    });
  };

  if (state.kind === "work") {
    const [[, kept]] = state.found;
    const { project } = kept.value;
    // The English of these pages is British.
    const when = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { dateStyle: "long", timeStyle: "short" }).format(kept.at);
    const photos = project.pictures.filter(({ from }) => typeof from !== "number").length;
    return (
      <div className="kept-here">
        <p data-user-content="">
          <strong>{project.sample ? t("Sample trail") : project.name}</strong>
          {photos ? t("Kept in this browser since {when}, with your photos.", { when }) : t("Kept in this browser since {when}.", { when })}
        </p>
        <button type="button" className="plain" onClick={() => void clear()}>
          <Trash2 size={18} strokeWidth={2} aria-hidden="true" />
          Clear saved work
        </button>
      </div>
    );
  }
  return (
    <div className="kept-here" aria-live="polite">
      <p>{state.kind === "asking" ? "Looking into the storage of this browser…" : state.kind === "refused" ? "This browser does not store anything." : "At the moment, no work is kept in this browser."}</p>
    </div>
  );
}
