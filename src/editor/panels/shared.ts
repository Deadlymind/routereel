import type { Look } from "@/engine/scene";
import type { Project } from "../project";
import type { Made } from "../use-made";

/** What every panel needs: the project, what follows from it, and the two ways to change it. */
export type Desk = {
  readonly project: Project;
  readonly made: Made;
  /** Changes with the same label that follow each other quickly are undone together. */
  readonly edit: (patch: Partial<Project> | ((now: Project) => Partial<Project>), label?: string) => void;
  readonly paint: (patch: Partial<Look>, label?: string) => void;
};
