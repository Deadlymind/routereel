"use client";
import { FolderOpen, Pause, Play } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Box } from "@/engine/camera";
import { ridgeLine } from "@/engine/draw-frame";
import { clamp, soft } from "@/engine/numbers";
import { momentAt } from "@/engine/route";
import { makeScene, turned } from "@/engine/scene";
import { quiet } from "@/engine/screen";
import { wordsFor } from "@/engine/words";
import { enterEditor, routeFiles } from "@/editor/entry";
import { t } from "@/i18n";
import { toast, useIntake } from "@/kit";
import { sampleRoute, sampleSigns, startLook, useSampleLand } from "@/map/sample-scene";
import { useScreen } from "@/map/use-screen";
import { Choice } from "@/ui/controls";
import { useFrames, useGlide, useStill } from "@/ui/motion";
import { Ridge } from "@/ui/Ridge";
import { useLocale } from "@/use-locale";

/** Where the marker stands after the map has risen: just below the real summit. */
const first = 0.44;
const relief = startLook.tilt;
/** Seconds for the whole way when it is played. */
const film = 20;

export function useFileDoor() {
  return useIntake({
    accept: routeFiles,
    dropText: t("Drop to open the route"),
    onFiles: ([file]) => {
      enterEditor({ kind: "file", file }).catch(() => toast.error(t("This browser refuses to store anything, so the file cannot be handed to the editor."), { description: t("Open the editor and choose the file there.") }));
    },
  });
}

export function Hero() {
  const lang = useLocale();
  const { resolvedTheme } = useTheme();
  const still = useStill();
  const { route } = sampleRoute();
  const land = useSampleLand();
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const floor = useRef<HTMLDivElement>(null);
  const door = useFileDoor();
  const glide = useGlide();

  const [at, setAt] = useState(first);
  const [pose, setPose] = useState({ tilt: relief, turn: 0 });
  const [close, setClose] = useState(0);
  const [moving, setMoving] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [risen, setRisen] = useState(false);
  const drag = useRef<{ x: number; y: number; tilt: number; turn: number } | null>(null);

  const text = useMemo(() => wordsFor(lang, "km", "pace"), [lang]);
  const heights = useMemo(() => {
    const all = ridgeLine(route, 260);
    const low = route.low ?? 0;
    const range = (route.high ?? 1) - low || 1;
    return Array.from(all, (height) => 0.1 + (0.9 * (height - low)) / range);
  }, [route]);
  const scene = useMemo(
    () => land && makeScene({ route, land, look: { ...startLook, sheet: resolvedTheme === "dark" ? "Night hike" : "Meadow", zoom: 1.55 }, signs: sampleSigns(land), words: text }),
    [route, land, resolvedTheme, text],
  );
  const posed = useMemo(() => scene && (pose.tilt === relief && pose.turn === 0 ? scene : turned(scene, pose.tilt, pose.turn)), [scene, pose]);

  // The one big moment: the flat map rises, and the marker walks up to the summit.
  useEffect(() => {
    if (!scene || risen) return;
    if (still) {
      setRisen(true);
      return;
    }
    setMoving(true);
    glide(
      1.5,
      (share) => {
        setPose({ tilt: relief * soft(share), turn: -0.28 * (1 - soft(share)) });
        setAt(first * soft(share * 0.9 + 0.1));
      },
      () => {
        setMoving(false);
        setRisen(true);
        setPose({ tilt: relief, turn: 0 });
        setAt(first);
      },
    );
  }, [scene, risen, still, glide]);

  useScreen(canvas, ({ width, height, dpr }) => {
    const element = canvas.current;
    if (!posed || !element) return null;
    const whole = element.getBoundingClientRect();
    const block = words.current?.getBoundingClientRect();
    const ground = floor.current?.getBoundingClientRect();
    const wide = whole.width > 900;
    const left = wide && block ? block.right - whole.left + 20 : 26;
    const top = wide || !block ? 84 : block.bottom - whole.top + 26;
    const bottom = ground ? ground.top - whole.top + (wide ? 26 : 34) : whole.height;
    const box: Box = { x: left * dpr, y: top * dpr, width: Math.max(120, whole.width - left - (wide ? 76 : 26)) * dpr, height: Math.max(120, bottom - top) * dpr };
    return { scene: posed, tick: { ...quiet, metres: at * route.length, close }, bare: { box, unit: (wide ? Math.min(1, height / dpr / 900) : 0.66) * dpr * (width > 0 ? 1 : 0) }, moving };
  });

  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settle.current), []);
  /** The camera comes closer as soon as somebody walks. */
  const approach = () => {
    if (close > 0) return;
    if (still) setClose(1);
    else glide(0.7, (share) => setClose(Math.max(0.001, soft(share))));
  };
  const tiltTo = (tilt: number) => {
    const from = pose;
    if (still) {
      setPose({ tilt, turn: 0 });
      return;
    }
    setMoving(true);
    glide(0.6, (share) => setPose({ tilt: from.tilt + (tilt - from.tilt) * soft(share), turn: from.turn * (1 - soft(share)) }), () => setMoving(false));
  };

  useFrames(playing, (seconds) => {
    const next = at + seconds / film;
    setAt(Math.min(1, next));
    if (next >= 1) setPlaying(false);
  });
  const toggle = () => {
    approach();
    if (!playing && at >= 1) setAt(0);
    setPlaying(!playing);
  };

  const now = momentAt(route, at * route.length);
  const boards = [text.join(text.distance(now.d)), text.join(text.height(now.z)), text.join(text.tempoOf(now.speed ?? 0))];

  return (
    <section className="hero">
      <canvas
        ref={canvas}
        className="hero-map"
        role="img"
        aria-label={t("Relief map of the sample route")}
        onPointerDown={(event) => {
          if (event.button || !scene) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, ...pose };
        }}
        onPointerMove={(event) => {
          const from = drag.current;
          if (!from) return;
          const dx = event.clientX - from.x;
          const dy = event.clientY - from.y;
          if (!moving && Math.hypot(dx, dy) < 4) return;
          setRisen(true);
          setMoving(true);
          setPose({ turn: from.turn - dx * 0.005, tilt: event.pointerType === "touch" ? from.tilt : clamp(from.tilt - dy * 0.004, 0, 1.12) });
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          setMoving(false);
        }}
      />
      <div ref={words} className="hero-words">
        <h1>Turn your GPS route into a film</h1>
        <p>Open the file from your watch or phone. RouteReel folds a paper mountain under it, sends a marker along the way and saves the walk as a video. Nothing is uploaded.</p>
        <div className="hero-doors">
          {door.field}
          <button type="button" className="board" onClick={door.pick}>
            <FolderOpen size={21} strokeWidth={2} aria-hidden="true" />
            Open a GPS file
          </button>
          <button type="button" className="link" onClick={() => enterEditor({ kind: "sample", metres: at * route.length, ...pose }).catch(() => location.assign("/editor/"))}>
            Open this route in the editor
          </button>
        </div>
        <small>GPX, TCX, FIT, KML or GeoJSON, up to 25 MB</small>
      </div>
      <div ref={floor} className="hero-floor">
        <div className="hero-view">
          <Choice label={t("View")} quiet value={pose.tilt < 0.1 ? "flat" : "relief"} options={[{ value: "flat", text: t("Flat") }, { value: "relief", text: t("Relief") }]} onChange={(value) => tiltTo(value === "flat" ? 0 : relief)} />
        </div>
        <Ridge
          heights={heights}
          at={at}
          tall={150}
          label={t("Place on the route")}
          valueText={boards.join(", ")}
          boards={boards}
          onSeek={(next) => {
            setPlaying(false);
            setRisen(true);
            approach();
            setAt(next);
          }}
          onToggle={toggle}
        />
        <div className="hero-foot">
          <button type="button" className="round" onClick={toggle} aria-label={playing ? t("Pause") : t("Play")}>
            {playing ? <Pause size={20} strokeWidth={2.4} aria-hidden="true" /> : <Play size={20} strokeWidth={2.4} aria-hidden="true" />}
          </button>
          <p>Drag the signpost to walk, or the map to turn it.</p>
          <p className="hero-name">
            <span data-user-content="">{`${t("The ridge loop")}, ${text.join(text.distance(route.length, 1))}`}</span>
          </p>
        </div>
      </div>
    </section>
  );
}
