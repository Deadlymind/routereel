"use client";
import { LockKeyhole, LockKeyholeOpen, Pause, Play } from "lucide-react";
import { useMemo, useRef } from "react";
import type { Clock, Tick } from "@/engine/clock";
import { ridgeAt, ridgeLine } from "@/engine/draw-frame";
import { clamp } from "@/engine/numbers";
import { momentAt, type Route } from "@/engine/route";
import type { Words } from "@/engine/words";
import { t } from "@/i18n";
import { PhotoView } from "@/ui/PhotoView";
import { Ridge } from "@/ui/Ridge";
import type { Placed } from "./use-made";

type Props = {
  route: Route;
  clock: Clock;
  tick: Tick;
  seconds: number;
  playing: boolean;
  words: Words;
  placed: readonly Placed[];
  picked: string | null;
  hidden: string | null;
  onSeek: (metres: number) => void;
  onToggle: () => void;
  onPick: (id: string, metres: number) => void;
  onMove: (id: string, metres: number) => void;
  onHidden: () => void;
};

/** A mostly flat route must not look like the Alps here either. */
function shape(route: Route): number[] {
  const low = route.low ?? 0;
  const range = Math.max((route.high ?? 0) - low, 60);
  return Array.from(ridgeLine(route, 300), (height) => (route.z ? 0.14 + (0.86 * (height - low)) / range : 0.14));
}

/** Says at every moment what is kept back, and leads to where that is set. */
export function Lock({ hidden, onOpen }: { hidden: string | null; onOpen: () => void }) {
  const Icon = hidden ? LockKeyhole : LockKeyholeOpen;
  return (
    <button type="button" className={hidden ? "lock" : "lock open"} onClick={onOpen}>
      <Icon size={17} strokeWidth={2.2} aria-hidden="true" />
      <span data-user-content="">{hidden ? t("{distance} around start and finish hidden", { distance: hidden }) : t("Start and finish are visible")}</span>
    </button>
  );
}

/** The profile under the picture: the time axis of the film, with the photos standing where the marker stops. */
export function Timeline({ route, clock, tick, seconds, playing, words, placed, picked, hidden, onSeek, onToggle, onPick, onMove, onHidden }: Props) {
  const posts = useRef<HTMLDivElement>(null);
  /** The photo that is being dragged: where the finger took hold of it, and where it stood then. */
  const held = useRef<{ readonly x: number; readonly metres: number; moved: boolean } | null>(null);
  const heights = useMemo(() => shape(route), [route]);
  const now = momentAt(route, tick.metres);
  const facts = [
    words.join(words.distance(now.d)),
    ...(route.z ? [words.join(words.height(now.z))] : []),
    ...(route.duration ? [words.join(words.tempoOf(now.speed ?? 0))] : []),
    ...(now.heart === null ? [] : [words.join(words.heart(now.heart))]),
  ];
  return (
    <div className="timeline">
      <div className="timeline-line" style={{ "--first": heights[0], "--last": heights[heights.length - 1] } as React.CSSProperties}>
        <Ridge heights={heights} at={clamp(tick.metres / route.length)} label={t("Place on the route")} valueText={facts.join(", ")} onSeek={(share) => onSeek(share * route.length)} onToggle={onToggle} />
        <div ref={posts} className="posts">
          {placed.map(({ picture, metres, photo, caption }) => {
            if (metres === null) return null;
            const share = metres / route.length;
            return (
              <button
                key={picture.id}
                type="button"
                className="post"
                data-user-content=""
                aria-pressed={picked === picture.id}
                aria-label={t("Photo {name} at {place}", { name: caption, place: words.join(words.distance(metres)) })}
                style={{ "--share": `${share * 100}%`, "--high": ridgeAt(heights, share) } as React.CSSProperties}
                onPointerDown={(event) => {
                  if (event.button) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  held.current = { x: event.clientX, metres, moved: false };
                }}
                onPointerMove={(event) => {
                  const from = held.current;
                  const wide = posts.current?.getBoundingClientRect().width;
                  if (!from || !wide) return;
                  const dx = event.clientX - from.x;
                  // A click with an unsteady hand is not a move.
                  if (!from.moved && Math.abs(dx) < 5) return;
                  from.moved = true;
                  onMove(picture.id, clamp(from.metres + (dx / wide) * route.length, 0, route.length));
                }}
                onLostPointerCapture={() => {
                  held.current = null;
                }}
                onClick={() => onPick(picture.id, metres)}
                onKeyDown={(event) => {
                  const step = (event.shiftKey ? 0.05 : 0.005) * route.length;
                  const next = { ArrowLeft: metres - step, ArrowRight: metres + step }[event.key];
                  if (next === undefined) return;
                  event.preventDefault();
                  event.stopPropagation();
                  onMove(picture.id, clamp(next, 0, route.length));
                }}
              >
                {photo ? <PhotoView photo={photo} /> : <span className="photo-view" />}
              </button>
            );
          })}
        </div>
      </div>
      <div className="timeline-foot">
        <button type="button" className="round" onClick={onToggle} aria-label={playing ? t("Pause") : t("Play")}>
          {playing ? <Pause size={19} strokeWidth={2.4} aria-hidden="true" /> : <Play size={19} strokeWidth={2.4} aria-hidden="true" />}
        </button>
        <span className="timeline-time figure" data-user-content="">
          {words.time(Math.min(seconds, clock.total))} / {words.time(clock.total)}
        </span>
        <span className="timeline-facts figure" data-user-content="">
          {facts.map((fact, index) => (
            <span key={["distance", "second", "third", "fourth"][index]}>{fact}</span>
          ))}
        </span>
        <Lock hidden={hidden} onOpen={onHidden} />
      </div>
    </div>
  );
}
