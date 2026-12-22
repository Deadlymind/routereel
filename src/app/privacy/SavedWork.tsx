"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { type Draft, draftName, forgetWork } from "@/editor/entry";
import { t } from "@/i18n";
import { readKey, toast, writeKey } from "@/kit";
import { useLocale } from "@/use-locale";

type Kept = { readonly at: number; readonly version: number; readonly value: Draft };
type State = { readonly kind: "asking" | "nothing" | "refused" } | { readonly kind: "work"; readonly kept: Kept };

/** What the editor has put aside in this browser at this moment, and the way to get rid of it. */
export function SavedWork() {
  const lang = useLocale();
  const [state, setState] = useState<State>({ kind: "asking" });
  useEffect(() => {
    let active = true;
    const ask = () =>
      readKey<Kept>(draftName).then(
        (kept) => active && setState(kept?.value?.project ? { kind: "work", kept } : { kind: "nothing" }),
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

  const clear = async (kept: Kept) => {
    try {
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
          writeKey(draftName, kept).then(
            () => setState({ kind: "work", kept }),
            () => toast.error(t("This browser does not store anything.")),
          );
        },
      },
    });
  };

  if (state.kind === "work") {
    const { kept } = state;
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
        <button type="button" className="plain" onClick={() => void clear(kept)}>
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
