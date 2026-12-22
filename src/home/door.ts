"use client";
import { enterEditor, routeFiles } from "@/editor/entry";
import { t } from "@/i18n";
import { toast, useIntake } from "@/kit";

/** Takes a file on a page that is not the editor, and carries it there. */
export function useFileDoor() {
  return useIntake({
    accept: routeFiles,
    dropText: t("Drop to open the route"),
    onFiles: ([file]) => {
      enterEditor({ kind: "file", file }).catch(() => toast.error(t("This browser refuses to store anything, so the file cannot be handed to the editor."), { description: t("Open the editor and choose the file there.") }));
    },
  });
}
