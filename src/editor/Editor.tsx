"use client";
import { EyeOff, Flag, Images, LoaderCircle, Mountain, Route as RouteIcon, Type } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ToolError, clamp, explain, soft } from "@/engine/numbers";
import { metresOf, momentAt, pointAt } from "@/engine/route";
import { readFile } from "@/engine/read";
import { sampleTrack } from "@/engine/sample";
import { writeGpx } from "@/engine/gpx";
import { chosen, firstChoice, type TrackFile } from "@/engine/track";
import { wordsFor } from "@/engine/words";
import { t } from "@/i18n";
import { type Command, fileName, save, toast, useCommands, useDraft, useHistory, useIntake } from "@/kit";
import { useGlide, useStill } from "@/ui/motion";
import { type Tab, Tabs } from "@/ui/Tabs";
import { useLocale } from "@/use-locale";
import { Bar } from "./Bar";
import { draftName, draftVersion, type Draft, routeFiles, takeEntry } from "./entry";
import { Export } from "./Export";
import { type Output, startOutput } from "./output";
import { MapPanel } from "./panels/MapPanel";
import { PhotosPanel } from "./panels/PhotosPanel";
import { RacePanel } from "./panels/RacePanel";
import { RoutePanel } from "./panels/RoutePanel";
import type { Desk } from "./panels/shared";
import { TextPanel } from "./panels/TextPanel";
import { takePhotos } from "./photos";
import { limits, newProject, type Project, ratioOf, sampleProject, shortName, tooFar } from "./project";
import { Stage } from "./Stage";
import { Lock, Timeline } from "./Timeline";
import { useMade } from "./use-made";
import { usePlayer } from "./use-player";
import { useSaving } from "./use-saving";
import "./editor.css";

type Panel = "route" | "map" | "text" | "photos" | "race";
const photoFiles = "image/*,.jpg,.jpeg,.png,.webp,.avif,.heic,.heif";
const isPhoto = (file: File) => file.type.startsWith("image/") || /\.(jpe?g|png|webp|avif|hei[cf])$/i.test(file.name);
/** The name without its ending, also for "tour.gpx.gz". */
const plainName = (name: string) => name.replace(/(\.(gpx|tcx|fit|kml|geojson|json|xml))?(\.(gz|zip|kmz))?$/i, "") || name;
/** On a phone a film as wide as a screen would be a strip two fingers high. */
const firstProject = (): Project => ({ ...sampleProject(), shape: window.matchMedia("(max-width: 600px)").matches ? "4:5" : "16:9" });
/** The same object when nothing in the patch is new. Then there is nothing to undo either. */
const patched = <T extends object>(now: T, patch: Partial<T>): T => ((Object.keys(patch) as (keyof T)[]).some((key) => !Object.is(now[key], patch[key])) ? { ...now, ...patch } : now);
/** Where the marker comes to rest after a route was opened: far enough that there is something to see. */
const rest = 0.36;
/** Milliseconds this browser may take to hand back the last work. Some never do: then the editor opens without it. */
const patience = 3000;
/** The names of a few files, and how many more there are. */
const listed = (names: readonly string[]): string => (names.length > 4 ? t("{names} and {count} more", { names: names.slice(0, 3).join(", "), count: names.length - 3 }) : names.join(", "));

/** Stands on the desk until there is something to show. */
export const Unfolding = () => <p className="stage-wait">Unfolding the map…</p>;

export function Editor() {
  const lang = useLocale();
  const still = useStill();
  const { glide } = useGlide();
  const history = useHistory<Project>(firstProject);
  const { value: project, set } = history;
  const made = useMade(project, lang);
  const player = usePlayer(made.clock);
  const [output, setOutput] = useState<Output>(startOutput);
  const [panel, setPanel] = useState<Panel>("route");
  const [picked, setPicked] = useState<string | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const [reading, setReading] = useState<{ name: string; share: number } | null>(null);
  /** Where the marker goes as soon as the next route is on the map: to its resting place, or to a point of the file. */
  const [bound, setBound] = useState<"rest" | number | null>("rest");
  /** Until the last work has been read, the sample stands where it belongs. Nobody should see that. */
  const [opening, setOpening] = useState(true);
  /** The browser did not hand it back in time. Work can begin all the same, and whatever comes late is still taken. */
  const [late, setLate] = useState(false);
  const saving = useSaving(project, made, output, player);

  const latest = useRef({ project, made, player, panel });
  useEffect(() => {
    latest.current = { project, made, player, panel };
  });

  // The work and the settings for saving are kept together. An untouched sample is not worth keeping.
  const touched = history.canUndo || history.canRedo;
  const [restored, setRestored] = useState(false);
  const draft = useDraft<Draft>(
    draftName,
    useMemo(() => (touched || restored ? { project, output } : null), [touched, restored, project, output]),
    (saved) => {
      const fresh = sampleProject();
      history.reset({ ...fresh, ...saved.project, look: { ...fresh.look, ...saved.project.look } });
      setOutput({ ...startOutput, ...saved.output });
      setRestored(true);
      // It may also be the version of another tab, which is chosen later.
      setBound("rest");
      setPicked(null);
    },
    draftVersion,
  );

  /** Nothing of the work will be there tomorrow: the browser refuses to store it, or does not answer. */
  const forgets = draft.refused || (late && !draft.ready);
  // On a narrow screen the bar has no room for the whole sentence. So a message says it as well, as soon as there is something to lose, and stays until somebody closes it.
  useEffect(() => {
    if (!forgets || !touched) return;
    toast.error(t("This browser keeps nothing. Save before you leave."), { id: "keeps-nothing", duration: Number.POSITIVE_INFINITY });
    return () => toast.dismiss("keeps-nothing");
  }, [forgets, touched]);

  const edit = useCallback<Desk["edit"]>((patch, label) => set((now) => patched(now, typeof patch === "function" ? patch(now) : patch), label), [set]);
  const paint = useCallback<Desk["paint"]>((patch, label) => set((now) => patched(now, { look: patched(now.look, patch) }), label), [set]);

  /** While the marker glides to its resting place. Whoever takes hold of anything ends that. */
  const gliding = useRef(false);
  const { seek, pause, toggle } = player;
  const { route: shown, landReady } = made;
  useEffect(() => {
    if (bound === null || !(draft.ready || late) || !shown || (bound === "rest" && !landReady)) return;
    setBound(null);
    gliding.current = false;
    if (bound !== "rest") {
      // What lies in the hidden part is not on the map. Its nearer end is.
      const [first, last] = [shown.origin[0], shown.origin[shown.count - 1]];
      seek(metresOf(shown, bound) ?? (Math.abs(bound - first) < Math.abs(bound - last) ? 0 : shown.length));
      return;
    }
    // By metres and not by seconds: a photo that is opened in the meantime adds time to the film.
    const end = shown.length * rest;
    if (still) {
      seek(end);
      return;
    }
    gliding.current = true;
    glide(1.7, (share) => {
      if (gliding.current) seek(soft(share) * end);
    });
  }, [bound, draft.ready, late, shown, landReady, still, glide, seek]);
  const walk = useCallback(
    (metres: number, since?: number) => {
      gliding.current = false;
      pause();
      seek(metres, since);
    },
    [pause, seek],
  );
  const play = useCallback(() => {
    gliding.current = false;
    setPicked(null);
    toggle();
  }, [toggle]);

  // Files can arrive before the last work has been read back. They wait for it.
  const [gate] = useState(() => {
    let open: () => void = () => undefined;
    const passed = new Promise<void>((done) => {
      open = done;
    });
    return { passed, open };
  });
  const turn = useRef(0);
  const readRoute = useCallback(async (file: File, take: (opened: TrackFile) => void): Promise<void> => {
    turn.current += 1;
    const mine = turn.current;
    setReading({ name: file.name, share: 0 });
    try {
      const opened = await readFile(file, (share) => {
        if (turn.current === mine) setReading({ name: file.name, share });
      });
      // Somebody chose another file in the meantime.
      if (turn.current === mine) take(opened);
    } catch (problem) {
      if (turn.current === mine) toast.error(explain(problem, "This file could not be read."), { id: "reading", description: <span data-user-content="">{file.name}</span> });
    } finally {
      if (turn.current === mine) setReading(null);
    }
  }, []);

  const openRoute = useCallback(
    (file: File) =>
      readRoute(file, (opened) => {
        const { project: before, player: hand } = latest.current;
        hand.pause();
        const next = newProject(opened, plainName(file.name), before);
        set(next);
        hand.seek(0);
        setPicked(null);
        setFocus(null);
        setPanel("route");
        setBound("rest");
        const words = wordsFor(lang, next.units, next.tempo);
        toast.success(t("{name} is open.", { name: file.name }), {
          id: "reading",
          description: t("Everything within {distance} of the start and the finish is hidden, here and in every file you save.", { distance: words.join(words.short(next.radius)) }),
          duration: 9000,
        });
      }),
    [readRoute, set, lang],
  );
  const openRival = useCallback(
    (file: File) =>
      readRoute(file, (opened) => {
        const track = chosen(opened, firstChoice(opened));
        const apart = tooFar(latest.current.made.track, track);
        if (apart !== null) throw new ToolError("The second track is far away from the first. A race needs two tracks of the same place.");
        edit({ rival: { track, name: shortName(track.name || plainName(file.name)), sample: false } });
        setPanel("race");
        toast.success(t("{name} joins the race.", { name: file.name }), { id: "reading" });
      }),
    [readRoute, edit],
  );
  const addPhotos = useCallback(
    async (files: File[]): Promise<void> => {
      for (;;) {
        const { made: now, player: hand, project: then } = latest.current;
        if (!now.route || !now.whole) {
          toast.error(t("There is no route on the map that the photos could be placed on."));
          return;
        }
        const room = limits.pictures - then.pictures.length;
        if (room <= 0) {
          toast.error(t("{count} photos are as many as one video takes. Remove one first.", { count: limits.pictures }));
          return;
        }
        setPanel("photos");
        const wanted = files.length === 1 ? files[0].name : t("{count} photos", { count: files.length });
        setReading({ name: wanted, share: 0 });
        const here = metresOf(now.whole, pointAt(now.route, hand.tick.metres)) ?? 0;
        const { pictures, failed, lost } = await takePhotos(files.slice(0, room), now.whole, now.flat, here);
        setReading((shown) => (shown?.name === wanted ? null : shown));
        // Another route was opened in the meantime. The photos look for their places on that one.
        if (latest.current.made.track !== now.track) continue;
        if (pictures.length) {
          edit((project) => ({ pictures: [...project.pictures, ...pictures].slice(0, limits.pictures) }));
          const [first] = pictures;
          setPicked(first.id);
          const metres = metresOf(now.route, first.point);
          if (metres !== null) walk(metres, 0.9);
        }
        // Twenty photos of a kind this browser cannot open are one message.
        const troubles = new Map<string, string[]>();
        for (const { name, why } of failed) {
          const trouble = explain(why, "This photo could not be opened.");
          troubles.set(trouble, [...(troubles.get(trouble) ?? []), name]);
        }
        for (const [trouble, names] of troubles) toast.error(trouble, { description: <span data-user-content="">{listed(names)}</span> });
        if (files.length > room) toast.warning(t("{count} photos are as many as one video takes. The others were left out.", { count: limits.pictures }));
        if (lost === 1) toast(t("Nothing in the file says where it was taken."), { description: t("It stands where the marker was. Drag it along the profile to move it."), duration: 9000 });
        if (lost > 1) toast(t("{count} photos do not say where they were taken.", { count: lost }), { description: t("They stand where the marker was. Drag them along the profile to move them."), duration: 9000 });
        return;
      }
    },
    [edit, walk],
  );

  /** Everything that comes in: routes, photos, or a route together with its photos. */
  const takeFiles = useCallback(
    async (files: File[], as: "route" | "rival" = "route") => {
      await gate.passed;
      const photos = files.filter(isPhoto);
      const routes = files.filter((file) => !isPhoto(file));
      if (routes.length) {
        if (as === "rival") await openRival(routes[0]);
        else {
          await openRoute(routes[0]);
          if (routes[1]) await openRival(routes[1]);
        }
        if (routes.length > (as === "rival" ? 1 : 2)) toast.warning(t("A video has room for two routes. The others were left out."));
      }
      if (!photos.length) return;
      // The new route has to be on the map before photos can be placed on it.
      if (routes.length) await new Promise((done) => setTimeout(done, 60));
      await addPhotos(photos);
    },
    [gate, openRoute, openRival, addPhotos],
  );
  const intake = useIntake({
    accept: `${routeFiles},${photoFiles}`,
    multiple: true,
    dropText: panel === "race" ? t("Drop a second track to race against") : t("Drop a route, photos or both"),
    // What is dropped while the race is being set up is meant for the race.
    onFiles: (files, how) => void takeFiles(files, panel === "race" && (how === "dropped" || how === "pasted") ? "rival" : "route"),
  });
  const photoField = useRef<HTMLInputElement>(null);
  const rivalField = useRef<HTMLInputElement>(null);

  // What the home page handed over. It comes on top of the last work, so that can be brought back.
  const entered = useRef(false);
  useEffect(() => {
    if (!opening) return;
    const timer = setTimeout(() => {
      setLate(true);
      setOpening(false);
      gate.open();
    }, patience);
    return () => clearTimeout(timer);
  }, [opening, gate]);
  useEffect(() => {
    if (!draft.ready || entered.current) return;
    entered.current = true;
    takeEntry()
      .catch(() => null)
      .then((entry) => {
        setOpening(false);
        gate.open();
        // Whoever did not want to wait any longer has chosen another file by now.
        if (!entry || turn.current > 0) return;
        if (entry.kind === "file") {
          void takeFiles([entry.file]);
          return;
        }
        const before = latest.current.project;
        const next = sampleProject(before);
        const shown = { ...next, look: { ...next.look, tilt: entry.tilt, turn: entry.turn } };
        setBound(entry.point);
        if (!restored && !touched) {
          history.reset(shown);
          return;
        }
        set(shown);
        toast(t("This is the sample. Your last work is still here."), { action: { label: t("Back to it"), onClick: () => set(before) }, duration: 12_000 });
      });
  }, [draft.ready, gate, takeFiles, set, restored, touched, history]);

  const openSample = useCallback(() => {
    set((now) => sampleProject(now));
    setPicked(null);
    setFocus(null);
    setBound("rest");
  }, [set]);
  const removePhoto = useCallback(
    (id: string) => {
      const { file, pictures } = latest.current.project;
      const at = pictures.findIndex((one) => one.id === id);
      if (at < 0) return;
      edit((now) => ({ pictures: now.pictures.filter((one) => one.id !== id) }));
      setPicked(null);
      // Brings back this photo, also when something else was changed in the meantime.
      const bring = () => edit((now) => (now.file !== file || now.pictures.some((one) => one.id === id) ? {} : { pictures: [...now.pictures.slice(0, at), pictures[at], ...now.pictures.slice(at)] }));
      toast(t("The photo is gone."), { id: "photo", action: { label: t("Undo"), onClick: bring } });
    },
    [edit],
  );
  const settings = useRef<HTMLDivElement>(null);
  /** On a phone the settings lie further down, below the picture that stays. Whoever picks a tab is taken there. */
  const turnTo = (next: Panel) => {
    setPanel(next);
    if (!window.matchMedia("(max-width: 900px)").matches) return;
    requestAnimationFrame(() => {
      const stage = settings.current?.closest(".editor")?.querySelector(".stage");
      if (!settings.current || !stage) return;
      const { position, top } = getComputedStyle(stage);
      const covered = position === "sticky" ? stage.clientHeight + Number.parseFloat(top) : 0;
      window.scrollBy({ top: settings.current.getBoundingClientRect().top - covered, behavior: still ? "auto" : "smooth" });
    });
  };
  const { route, clock, scene, words, placed } = made;
  const pickPhoto = useCallback(
    (id: string, metres: number | null) => {
      setPicked(id);
      setPanel("photos");
      // A moment after the marker stopped, when the photo is up.
      if (metres !== null) walk(metres, 0.9);
    },
    [walk],
  );
  const reverse = useCallback(
    (next: boolean) => {
      const { made: now, player: hand } = latest.current;
      edit({ reverse: next });
      if (now.route) hand.seek(now.route.length - hand.tick.metres);
    },
    [edit],
  );
  const saveRoute = () => {
    if (!route) return;
    save(new Blob([writeGpx(route, made.flat, made.title || project.name)], { type: "application/gpx+xml" }), fileName(made.title || project.name, "gpx", "route"));
  };

  const step = (share: number) => {
    if (route) walk(clamp(player.tick.metres + share * route.length, 0, route.length));
  };
  const main = project.as === "poster" ? saving.savePoster : saving.saveFilm;
  const film = project.as === "film";
  const commands: Command[] = [
    { id: "save", title: film ? t("Save video") : t("Save poster"), group: "File", keys: "mod+s", run: main, when: Boolean(scene) && saving.work === null },
    { id: "frame", title: t("Save frame as PNG"), group: "File", keys: "mod+shift+s", run: saving.saveFrame, when: Boolean(scene) && film && saving.work === null },
    { id: "gpx", title: t("Save route as GPX"), group: "File", run: saveRoute, when: Boolean(route) },
    { id: "open", title: t("Open GPS file"), group: "File", keys: "mod+o", run: intake.pick },
    { id: "photos", title: t("Add photos"), group: "File", run: () => photoField.current?.click(), when: Boolean(route) },
    { id: "undo", title: t("Undo"), group: "Edit", keys: "mod+z", run: history.undo, when: history.canUndo },
    { id: "redo", title: t("Redo"), group: "Edit", keys: ["mod+shift+z", "mod+y"], run: history.redo, when: history.canRedo },
    // With nothing left to take back, the keys end here. In a field the browser would go on with an undo of its own, which puts old letters beside the new ones.
    { id: "undo-end", title: t("Undo"), group: "Edit", keys: "mod+z", run: () => undefined, when: !history.canUndo, onlyKeys: true },
    { id: "redo-end", title: t("Redo"), group: "Edit", keys: ["mod+shift+z", "mod+y"], run: () => undefined, when: !history.canRedo, onlyKeys: true },
    { id: "remove", title: t("Remove the photo"), group: "Edit", keys: ["delete", "backspace"], run: () => picked && removePhoto(picked), when: picked !== null, onlyKeys: true },
    { id: "play", title: player.playing ? t("Pause") : t("Play"), group: "Video", keys: "space", run: play, when: film && Boolean(route) },
    { id: "back", title: t("One step back"), group: "Video", keys: "arrowleft", run: () => step(-0.01), when: film && Boolean(route), onlyKeys: true },
    { id: "on", title: t("One step on"), group: "Video", keys: "arrowright", run: () => step(0.01), when: film && Boolean(route), onlyKeys: true },
    { id: "far-back", title: t("A long step back"), group: "Video", keys: "shift+arrowleft", run: () => step(-0.05), when: film && Boolean(route), onlyKeys: true },
    { id: "far-on", title: t("A long step on"), group: "Video", keys: "shift+arrowright", run: () => step(0.05), when: film && Boolean(route), onlyKeys: true },
    { id: "film", title: t("Make a video"), group: "Video", run: () => edit({ as: "film" }), when: !film },
    { id: "poster", title: t("Make a poster"), group: "Video", run: () => edit({ as: "poster" }), when: film },
    { id: "flat", title: project.look.tilt < 0.1 ? t("Show the map in relief") : t("Show the map flat"), group: "Map", keys: "f", run: () => paint(project.look.tilt < 0.1 ? { tilt: 0.9 } : { tilt: 0, turn: 0 }) },
    { id: "escape", title: t("Deselect"), group: "Edit", keys: "escape", run: () => {
      setPicked(null);
      setFocus(null);
    }, when: picked !== null || focus !== null, onlyKeys: true },
  ];
  useCommands(commands);

  const tabs: Tab<Panel>[] = [
    { id: "route", text: t("Route"), icon: RouteIcon },
    { id: "map", text: t("Map"), icon: Mountain },
    { id: "text", text: t("Text"), icon: Type },
    { id: "photos", text: t("Photos"), icon: Images, count: project.pictures.length },
    { id: "race", text: t("Race"), icon: Flag, count: project.rival ? 2 : 0 },
  ];
  const desk: Desk = { project, made, edit, paint };
  const shownRadius = project.hide ? words.join(words.short(project.radius)) : null;
  const now = route ? momentAt(route, player.tick.metres) : null;

  return (
    <div className="editor" data-as={project.as} data-opening={opening || undefined} style={{ "--ratio": ratioOf(project) } as React.CSSProperties}>
      <h1 className="away">Editor</h1>
      {opening && <Unfolding />}
      {intake.field}
      <input
        ref={photoField}
        type="file"
        hidden
        multiple
        accept={photoFiles}
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          event.currentTarget.value = "";
          if (files.length) void takeFiles(files);
        }}
      />
      <input
        ref={rivalField}
        type="file"
        hidden
        accept={routeFiles}
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          event.currentTarget.value = "";
          if (files.length) void takeFiles(files, "rival");
        }}
      />
      <Bar project={project} edit={edit} onOpen={intake.pick} undo={history.undo} redo={history.redo} canUndo={history.canUndo} canRedo={history.canRedo} kept={forgets ? "refused" : draft.pending ? "soon" : draft.savedAt ? "yes" : null} />
      <div className="work">
        <Stage
          scene={scene}
          tick={player.tick}
          as={project.as}
          ratio={ratioOf(project)}
          // A highlighted colour belongs to its legend, and never to the film.
          focus={panel === "map" && saving.work === null ? focus : null}
          label={film ? t("Picture of the video at {place}", { place: now ? words.join(words.distance(now.d)) : "0" }) : t("The poster")}
          onTurn={(tilt, side) => paint({ tilt, turn: side })}
          onWalk={(metres) => walk(metres)}
        >
          {!route && (
            <div className="stage-note" role="status">
              <EyeOff size={30} strokeWidth={1.9} aria-hidden="true" />
              {made.whole ? (
                <>
                  <h2>Nothing left to show</h2>
                  <p>The hidden circles around the start and the finish cover the whole route.</p>
                  <div className="stage-doors">
                    {project.radius > limits.radius[0] && (
                      <button type="button" className="plain" onClick={() => edit({ radius: Math.max(limits.radius[0], Math.round(project.radius / 20) * 10) }, "radius")}>
                        Halve the circles
                      </button>
                    )}
                    <button type="button" className="plain" onClick={() => edit({ hide: false })}>
                      Show start and finish
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h2>Nobody moved here</h2>
                  <p>This part of the file stays on one spot. Choose another track under “Route details”.</p>
                </>
              )}
            </div>
          )}
          {reading && (
            <div className="stage-reading" role="status">
              <LoaderCircle className="turning" size={22} strokeWidth={2.2} aria-hidden="true" />
              <span>Reading your file…</span>
              <strong data-user-content="">{reading.name}</strong>
              <span className="stage-line" style={{ "--at": `${reading.share * 100}%` } as React.CSSProperties} />
            </div>
          )}
        </Stage>
        {film && route && clock && (
          <Timeline
            route={route}
            clock={clock}
            tick={player.tick}
            seconds={player.seconds}
            playing={player.playing}
            words={words}
            placed={placed}
            picked={picked}
            hidden={shownRadius}
            onSeek={(metres) => {
              setPicked(null);
              walk(metres);
            }}
            onToggle={play}
            onPick={pickPhoto}
            onMove={(id, metres) => {
              const point = pointAt(route, metres);
              edit((before) => ({ pictures: before.pictures.map((one) => (one.id === id ? { ...one, point, how: "hand" } : one)) }), `place-${id}`);
              setPicked(id);
              walk(metres, 0.9);
            }}
            onHidden={() => turnTo("route")}
          />
        )}
        {!(film && route && clock) && (
          <div className="timeline-foot">
            <Lock hidden={shownRadius} onOpen={() => turnTo("route")} />
          </div>
        )}
      </div>
      <div className="side">
        <Tabs label={t("Settings")} tabs={tabs} value={panel} onChange={turnTo} panel="panel" />
        {/* A new element for every tab, so that each begins at its top. */}
        <div key={panel} ref={settings} id="panel" className="panel" role="tabpanel" aria-labelledby={`panel-${panel}`}>
          {panel === "route" && <RoutePanel {...desk} onOpen={intake.pick} onSample={openSample} onReverse={reverse} onSaveRoute={saveRoute} />}
          {panel === "map" && <MapPanel {...desk} focus={focus} onFocus={setFocus} />}
          {panel === "text" && <TextPanel {...desk} />}
          {panel === "photos" && <PhotosPanel {...desk} picked={picked} busy={reading !== null} onAdd={() => photoField.current?.click()} onPick={pickPhoto} onRemove={removePhoto} />}
          {panel === "race" && <RacePanel {...desk} busy={reading !== null} onOpen={() => rivalField.current?.click()} onDog={() => edit({ rival: { track: sampleTrack("dog"), name: null, sample: true } })} />}
        </div>
        <Export {...desk} output={output} onOutput={(patch) => setOutput((before) => ({ ...before, ...patch }))} work={saving.work} onSave={main} onFrame={saving.saveFrame} makeFrame={saving.makeFrame} onCancel={saving.cancel} />
      </div>
    </div>
  );
}
