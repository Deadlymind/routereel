"use client";
import { FolderOpen, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Box } from "@/engine/camera";
import { ridgeLine } from "@/engine/draw-frame";
import { clamp, mix, soft } from "@/engine/numbers";
import { momentAt, pointAt, type Route } from "@/engine/route";
import { makeScene, turned, startLook } from "@/engine/scene";
import { quiet } from "@/engine/screen";
import { wordsFor } from "@/engine/words";
import { enterEditor } from "@/editor/entry";
import { t } from "@/i18n";
import { sampleRoute, sampleSigns, useSampleLand } from "@/map/sample-scene";
import { useScreen } from "@/map/use-screen";
import { useDark } from "@/ui/awake";
import { Choice } from "@/ui/controls";
import { useFrames, useGlide, useStill } from "@/ui/motion";
import { Ridge } from "@/ui/Ridge";
import { useLocale } from "@/use-locale";

const relief = startLook.tilt;
/** How the map lies once it has risen. */
const level = { tilt: relief, turn: 0 };
/** Seconds for the whole way when it is played. */
const film = 20;

/**
 * Where the marker stops after the opening: where the signpost stands on the
 * calm side of the map, under the words. On a phone that is almost home, where
 * the signpost covers no name.
 */
const restFor = (rtl: boolean): number => (window.innerWidth <= 900 ? 0.93 : rtl ? 0.9 : 0.26);

/** Heights along the way between 0 and 1, for the ridge. */
function shapeOf(route: Route, count = 260): number[] {
  const low = route.low ?? 0;
  const range = (route.high ?? 0) - low || 1;
  return Array.from(ridgeLine(route, count), (height) => 0.1 + (0.9 * (height - low)) / range);
}

/** The boxes of the lines of a text, measured from the corner of another element. */
function linesOf(element: Element | null | undefined, { left, top }: DOMRect): Box[] {
  if (!element) return [];
  const range = document.createRange();
  range.selectNodeContents(element);
  return Array.from(range.getClientRects(), (line) => ({ x: line.left - left, y: line.top - top, width: line.width, height: line.height }));
}
const scaled = ({ x, y, width, height }: Box, by: number): Box => ({ x: x * by, y: y * by, width: width * by, height: height * by });

export function Hero({ onOpen }: { onOpen: () => void }) {
  const lang = useLocale();
  const dark = useDark();
  const still = useStill();
  const { route } = sampleRoute();
  const land = useSampleLand();
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const floor = useRef<HTMLDivElement>(null);
  // The map that rises or lies down, and the camera that comes closer: neither may break the other off.
  const { glide: rise, halt: hold } = useGlide();
  const { glide: come } = useGlide();

  const [at, setAt] = useState(0.26);
  const [pose, setPose] = useState(level);
  /** The tilt that the map is on its way to. */
  const [goal, setGoal] = useState<number | null>(null);
  const [close, setClose] = useState(0);
  const [moving, setMoving] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [risen, setRisen] = useState(false);
  const drag = useRef<{ x: number; y: number; tilt: number; turn: number } | null>(null);

  const text = useMemo(() => wordsFor(lang, "km", "pace"), [lang]);
  const heights = useMemo(() => shapeOf(route), [route]);
  const scene = useMemo(
    () => land && makeScene({ route, land, look: { ...startLook, sheet: dark ? "Night hike" : "Meadow", zoom: 1.5 }, signs: sampleSigns(land), words: text }),
    [route, land, dark, text],
  );
  const posed = useMemo(() => scene && (pose.tilt === relief && pose.turn === 0 ? scene : turned(scene, pose.tilt, pose.turn)), [scene, pose]);

  // The one big moment: the flat map rises, and the marker sets out.
  useEffect(() => {
    if (!scene || risen) return;
    const rest = restFor(text.rtl);
    const arrive = () => {
      setMoving(false);
      setRisen(true);
      setPose(level);
      setAt(rest);
    };
    if (still) {
      arrive();
      return;
    }
    setMoving(true);
    rise(
      1.3,
      (share) => {
        setPose({ tilt: relief * soft(share), turn: -0.3 * (1 - soft(share)) });
        setAt(rest * soft(share * 0.85 + 0.15));
      },
      arrive,
    );
  }, [scene, risen, still, rise, text.rtl]);

  useScreen(canvas, ({ dpr }) => {
    const element = canvas.current;
    if (!posed || !element || !words.current || !floor.current) return null;
    const whole = element.getBoundingClientRect();
    const block = words.current.getBoundingClientRect();
    const ground = floor.current.getBoundingClientRect().top - whole.top;
    const wide = whole.width > 900;
    const side = wide ? 74 : 24;
    // Beside the words, on whichever side the language leaves free.
    const left = wide && !text.rtl ? block.right - whole.left + 24 : side;
    const right = wide && text.rtl ? block.left - whole.left - 24 : whole.width - side;
    const top = wide ? 92 : block.bottom - whole.top + 34;
    const bottom = ground + (wide ? 4 : -6);
    const box: Box = { x: left, y: top, width: Math.max(120, right - left), height: Math.max(110, bottom - top) };
    const avoid: Box[] = [
      ...["h1", "p", "small"].flatMap((name) => linesOf(words.current?.querySelector(name), whole)),
      ...["button", ".link"].flatMap((name) => Array.from(words.current?.querySelectorAll(name) ?? [], (one) => one.getBoundingClientRect()).map((one) => ({ x: one.left - whole.left, y: one.top - whole.top, width: one.width, height: one.height }))),
      { x: 0, y: 0, width: whole.width, height: 66 },
      { x: 0, y: ground + 20, width: whole.width, height: whole.height },
    ];
    return { scene: posed, tick: { ...quiet, metres: at * route.length, close }, as: { box: scaled(box, dpr), unit: (wide ? Math.min(1, whole.height / 900) : 0.68) * dpr, avoid: avoid.map((one) => scaled(one, dpr)) }, moving };
  });

  /** Whoever takes hold of anything while the map still rises goes on from the finished picture. */
  const settled = () => {
    hold();
    setGoal(null);
    setMoving(false);
    if (risen) return pose;
    setRisen(true);
    setPose(level);
    setAt(restFor(text.rtl));
    return level;
  };
  /** The camera comes closer as soon as somebody walks. */
  const approach = () => {
    if (close > 0) return;
    if (still) setClose(1);
    else come(0.7, (share) => setClose(Math.max(0.001, soft(share))));
  };
  const tiltTo = (tilt: number) => {
    const from = settled();
    if (still) {
      setPose({ tilt, turn: 0 });
      return;
    }
    setGoal(tilt);
    setMoving(true);
    rise(
      0.55,
      (share) => setPose({ tilt: mix(from.tilt, tilt, soft(share)), turn: from.turn * (1 - soft(share)) }),
      () => {
        setGoal(null);
        setMoving(false);
      },
    );
  };

  useFrames(playing, (seconds) => {
    const next = at + seconds / film;
    setAt(Math.min(1, next));
    if (next >= 1) setPlaying(false);
  });
  const toggle = () => {
    settled();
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
          drag.current = { x: event.clientX, y: event.clientY, ...settled() };
        }}
        onPointerMove={(event) => {
          const from = drag.current;
          if (!from) return;
          const dx = event.clientX - from.x;
          const dy = event.clientY - from.y;
          if (!moving && Math.hypot(dx, dy) < 4) return;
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
        <p>Open the file from your watch or phone. RouteReel lays out the land around it, walks the whole way again and saves that as a video. Nothing leaves your device.</p>
        <div className="hero-doors">
          <button type="button" className="board" onClick={onOpen}>
            <FolderOpen size={21} strokeWidth={2} aria-hidden="true" />
            Open a GPS file
          </button>
          <button type="button" className="link" onClick={() => enterEditor({ kind: "sample", point: pointAt(route, at * route.length), ...settled() }).catch(() => location.assign("/editor/"))}>
            Open this route in the editor
          </button>
        </div>
        <small>GPX, TCX, FIT, KML or GeoJSON, also zipped, up to 25 MB</small>
      </div>
      <div ref={floor} className="hero-floor">
        <Ridge
          heights={heights}
          at={at}
          label={t("Place on the route")}
          valueText={boards.join(", ")}
          boards={boards}
          onSeek={(next) => {
            setPlaying(false);
            settled();
            approach();
            setAt(next);
          }}
          onToggle={toggle}
        />
        <div className="hero-foot">
          <button type="button" className="round" onClick={toggle} aria-label={playing ? t("Pause") : t("Play")}>
            {playing ? <Pause size={20} strokeWidth={2.4} aria-hidden="true" /> : <Play size={20} strokeWidth={2.4} aria-hidden="true" />}
          </button>
          <p>
            <span>Drag the signpost to walk.</span> <span className="hero-more">Drag the map to turn it.</span>
          </p>
          <Choice label={t("View")} quiet value={(goal ?? pose.tilt) < 0.1 ? "flat" : "relief"} options={[{ value: "flat", text: t("Flat") }, { value: "relief", text: t("Relief") }]} onChange={(value) => tiltTo(value === "flat" ? 0 : relief)} />
        </div>
      </div>
    </section>
  );
}
