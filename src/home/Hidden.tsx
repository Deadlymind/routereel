"use client";
import { House, MoveDiagonal2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { onScreen, type View } from "@/engine/camera";
import { projection } from "@/engine/geo";
import type { Land } from "@/engine/land";
import { askLand } from "@/engine/land-client";
import { clamp } from "@/engine/numbers";
import { endsOf, momentAt, prepare, zonesFor } from "@/engine/route";
import { sampleMiddle } from "@/engine/sample";
import { lakeLevel } from "@/engine/sample-land";
import { makeScene, startLook } from "@/engine/scene";
import { quiet } from "@/engine/screen";
import { outline, still, type Surface } from "@/engine/surface";
import { wordsFor } from "@/engine/words";
import { t } from "@/i18n";
import { captionOf, type Room, useScreen, useSeen } from "@/map/use-screen";
import { useDark } from "@/ui/awake";
import { Trail } from "@/ui/controls";
import { useLocale } from "@/use-locale";
import { door, eveningRun } from "./evening";

/** Where the circle is moved to. The editor draws its own lot for every file. */
const chance = 0.3;
const least = 50;
const most = 500;
/** What both maps show: this place in the middle, and so many metres from left to right. */
const middle = { x: door[0] + 90, y: door[1] - 190 };

let asked: Promise<Land | null> | null = null;
const valley = (): Promise<Land | null> => {
  asked ??= askLand({ kind: "sample", water: lakeLevel, units: "km", step: 10, around: { x: middle.x, y: middle.y, reach: 2300 } });
  return asked;
};

export function Hidden() {
  const lang = useLocale();
  const dark = useDark();
  const section = useRef<HTMLElement>(null);
  const yours = useRef<HTMLCanvasElement>(null);
  const theirs = useRef<HTMLCanvasElement>(null);
  const near = useSeen(section);
  const [land, setLand] = useState<Land | null>(null);
  const [radius, setRadius] = useState(200);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const held = useRef(false);

  useEffect(() => {
    if (!near) return;
    let active = true;
    valley()
      .then((made) => {
        if (active) setLand(made);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [near]);
  useEffect(() => {
    const element = yours.current;
    if (!element) return;
    const watcher = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);

  const text = useMemo(() => wordsFor(lang, "km", "pace"), [lang]);
  const { track, flat, all } = useMemo(() => {
    const run = eveningRun();
    const onto = projection(sampleMiddle);
    return { track: run, flat: onto, all: prepare(run, onto).route };
  }, []);
  const { zone, cutting } = useMemo(() => {
    const zones = zonesFor(endsOf(track, flat), radius, chance);
    return { zone: zones[0], cutting: prepare(track, flat, { zones }) };
  }, [track, flat, radius]);
  const sheet = dark ? "Night hike" : "Meadow";
  const { route, hidden } = cutting;
  const scene = useMemo(() => land && route && makeScene({ route, land, look: { ...startLook, sheet, tilt: 0, camera: "whole", places: false, ahead: false }, words: text }), [route, land, sheet, text]);

  const across = size.width > 560 ? 2250 : 1750;
  const scale = size.width / across;
  // Both maps keep clear of both captions, or a number could stand on only one of them.
  const show = ({ width, height, dpr }: Room, over?: (surface: Surface, view: View) => void) =>
    scene && route && { scene, tick: { ...quiet, metres: route.length }, as: { box: { x: 0, y: 0, width, height }, unit: 0.86 * dpr, at: { ...middle, across }, avoid: [...captionOf(yours.current, dpr), ...captionOf(theirs.current, dpr)] }, marker: false, over };

  useScreen(
    yours,
    (room) =>
      show(room, (surface, view) => {
        if (!all || !scene) return;
        const { ink, halo } = scene.sheet;
        const unit = 0.86 * room.dpr;
        const [cx, cy] = onScreen(view, { x: zone.x, y: zone.y, z: view.base });
        surface.disc(cx, cy, zone.radius * view.scale, ink, 0.13);
        const rim = Float32Array.from(Array.from({ length: 121 }, (_, index) => (index * Math.PI) / 60).flatMap((angle) => [cx + Math.cos(angle) * zone.radius * view.scale, cy + Math.sin(angle) * zone.radius * view.scale]));
        surface.stroke(outline([rim], true), still, { colour: ink, width: 2.4 * unit });
        for (const [from, to] of hidden) {
          const points: number[] = [];
          for (let metres = from; metres <= to; metres += 6) {
            const { x, y } = momentAt(all, metres);
            points.push(...onScreen(view, { x, y, z: view.base }));
          }
          const line = outline([Float32Array.from(points)], false);
          surface.stroke(line, still, { colour: halo, width: 12 * unit });
          surface.stroke(line, still, { colour: ink, width: 5 * unit, dash: [8 * unit, 10 * unit], alpha: 0.75 });
        }
      }),
    { active: near },
  );
  useScreen(theirs, (room) => show(room), { active: near });

  /** The radius with which the circle would run through this point of the map. */
  const reach = (clientX: number, clientY: number) => {
    const box = yours.current?.getBoundingClientRect();
    if (!box?.width) return;
    const x = middle.x + (clientX - box.left - box.width / 2) / scale - door[0];
    const y = middle.y + (clientY - box.top - box.height / 2) / scale - door[1];
    // The circle grows and moves with the radius: |p - r·m| = r·s, solved for r.
    const [mx, my, s] = [(zone.x - door[0]) / radius, (zone.y - door[1]) / radius, zone.radius / radius];
    const a = s * s - mx * mx - my * my;
    const b = x * mx + y * my;
    const wanted = (-b + Math.sqrt(b * b + a * (x * x + y * y))) / a;
    setRadius(Math.round(clamp(wanted, least, most) / 5) * 5);
  };
  const place = (x: number, y: number) => ({ left: size.width / 2 + (x - middle.x) * scale, top: size.height / 2 + (y - middle.y) * scale });
  const kept = hidden.reduce((sum, [from, to]) => sum + to - from, 0);

  return (
    <section ref={section}>
      <div className="hidden-head">
        <h2>Nobody needs to know where you live</h2>
        <p>
          <span>The way to your front door is cut out of every video and picture until you say otherwise: 200 metres around the start and the finish.</span>{" "}
          <span>The circle sits a little off centre on purpose, or its middle would give the door away.</span>
        </p>
      </div>
      <div className="hidden-maps">
        <figure>
          <canvas
            ref={yours}
            role="img"
            aria-label={t("Map with the whole route. A circle covers the start and the finish.")}
            onPointerDown={(event) => {
              if (event.button) return;
              held.current = true;
              event.currentTarget.setPointerCapture(event.pointerId);
              reach(event.clientX, event.clientY);
            }}
            onPointerMove={(event) => {
              if (held.current) reach(event.clientX, event.clientY);
            }}
            onLostPointerCapture={() => {
              held.current = false;
            }}
          />
          {size.width > 0 && (
            <>
              <span className="hidden-door" style={place(door[0], door[1])} aria-hidden="true">
                <House size={19} strokeWidth={2.4} />
              </span>
              <span className="hidden-knob" style={place(zone.x + zone.radius * Math.SQRT1_2, zone.y + zone.radius * Math.SQRT1_2)} aria-hidden="true">
                <MoveDiagonal2 size={20} strokeWidth={2.4} />
              </span>
            </>
          )}
          <figcaption>What you see</figcaption>
        </figure>
        <figure>
          <canvas ref={theirs} role="img" aria-label={t("The same map as it appears in the video. The route begins and ends in the open.")} />
          <figcaption>What everybody else sees</figcaption>
        </figure>
      </div>
      <div className="hidden-foot">
        <Trail label={t("Hidden around home")} value={radius} min={least} max={most} step={5} unit={text.short(radius).unit} onChange={setRadius} />
        <output data-value="" aria-live="off">
          {t("{hidden} of {whole} stay between you and this browser.", { hidden: text.join(text.short(kept)), whole: text.join(text.distance(cutting.whole, 1)) })}
        </output>
      </div>
    </section>
  );
}
