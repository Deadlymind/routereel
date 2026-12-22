"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Clock, Tick } from "@/engine/clock";
import { clamp } from "@/engine/numbers";
import { quiet } from "@/engine/screen";
import { useFrames } from "@/ui/motion";

/** A place on the way, and the seconds since the marker got there: it may be standing in front of a photo. */
type Spot = { readonly metres: number; readonly since: number };
export type Player = {
  readonly tick: Tick;
  readonly seconds: number;
  readonly playing: boolean;
  seek: (metres: number, since?: number) => void;
  /** Goes to a moment of the film. */
  jump: (seconds: number) => void;
  toggle: () => void;
  pause: () => void;
};

/** The second of the film at which the marker is there. Without a photo to stand in front of, nothing keeps it from walking on. */
function secondOf(clock: Clock, { metres, since }: Spot): number {
  const arrived = clock.when(metres);
  const later = clamp(arrived + since, 0, clock.total);
  return Math.abs(clock.at(later).metres - clamp(metres, 0, clock.at(clock.total).metres)) < 0.5 ? later : arrived;
}

/** Remembers the place on the route rather than the second of the film, so the marker stays where it is while the film gets longer or shorter. */
export function usePlayer(clock: Clock | null): Player {
  const [spot, setSpot] = useState<Spot>({ metres: 0, since: 0 });
  const [playing, setPlaying] = useState(false);
  const seconds = useMemo(() => (clock ? secondOf(clock, spot) : 0), [clock, spot]);
  const latest = useRef({ clock, seconds });
  useEffect(() => {
    latest.current = { clock, seconds };
  });

  const jump = useCallback((to: number) => {
    const { clock: now } = latest.current;
    if (!now) return;
    const at = clamp(to, 0, now.total);
    latest.current.seconds = at;
    const { metres } = now.at(at);
    setSpot({ metres, since: at - now.when(metres) });
  }, []);
  const seek = useCallback((metres: number, since = 0) => setSpot({ metres, since }), []);
  const pause = useCallback(() => setPlaying(false), []);
  const toggle = useCallback(() => {
    const { clock: now, seconds: at } = latest.current;
    if (!now) return;
    if (!playing && at >= now.total - 0.05) jump(0);
    setPlaying(!playing);
  }, [playing, jump]);

  useFrames(playing && clock !== null, (passed) => {
    const { clock: now, seconds: at } = latest.current;
    if (!now) return;
    jump(at + passed);
    if (at + passed >= now.total) setPlaying(false);
  });

  const tick = clock?.at(seconds) ?? quiet;
  return useMemo(() => ({ tick, seconds, playing: playing && clock !== null, seek, jump, toggle, pause }), [tick, seconds, playing, clock, seek, jump, toggle, pause]);
}
