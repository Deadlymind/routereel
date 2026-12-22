"use client";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { onScreen } from "@/engine/camera";
import type { Tick } from "@/engine/clock";
import { clamp } from "@/engine/numbers";
import { type Scene, turned } from "@/engine/scene";
import { useScreen } from "@/map/use-screen";

type Props = {
  scene: Scene | null;
  tick: Tick;
  as: "film" | "poster";
  /** Width through height. */
  ratio: number;
  focus: number | null;
  label: string;
  /** The map was dragged to another side. */
  onTurn: (tilt: number, turn: number) => void;
  /** Somebody clicked on the route. */
  onWalk: (metres: number) => void;
  children?: ReactNode;
};

/** The picture as it will be saved, as large as the room allows. Dragging turns the map, a click on the route goes there. */
export function Stage({ scene, tick, as, ratio, focus, label, onTurn, onWalk, children }: Props) {
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0, dpr: 1 });
  const [pose, setPose] = useState<{ tilt: number; turn: number } | null>(null);
  const drag = useRef<{ x: number; y: number; tilt: number; turn: number; moved: boolean } | null>(null);

  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const watcher = new ResizeObserver(([entry]) => setRoom({ width: entry.contentRect.width, height: entry.contentRect.height, dpr: Math.min(2, window.devicePixelRatio || 1) }));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);

  const width = Math.max(1, Math.floor(Math.min(room.width, room.height * ratio)));
  const height = Math.max(1, Math.floor(width / ratio));
  const fixed = useMemo(() => ({ width: Math.round(width * room.dpr), height: Math.round(height * room.dpr) }), [width, height, room.dpr]);
  const posed = useMemo(() => (scene && pose ? turned(scene, pose.tilt, pose.turn) : scene), [scene, pose]);
  const screen = useScreen(canvas, () => posed && { scene: posed, tick, as, moving: pose !== null, focus }, { fixed, active: room.width > 0 });

  /** The metre of the route under a point of the picture, if there is one. */
  const under = (clientX: number, clientY: number): number | null => {
    const box = canvas.current?.getBoundingClientRect();
    const view = screen.current?.view();
    if (!box || !view || !scene) return null;
    const x = (clientX - box.left) * room.dpr;
    const y = (clientY - box.top) * room.dpr;
    const { trace } = scene;
    let best = 26 * room.dpr;
    let metres: number | null = null;
    for (let at = 1; at < trace.count; at += 1) {
      if (trace.starts.has(at)) continue;
      const [ax, ay] = onScreen(view, { x: trace.x[at - 1], y: trace.y[at - 1], z: trace.z[at - 1] });
      const [bx, by] = onScreen(view, { x: trace.x[at], y: trace.y[at], z: trace.z[at] });
      const share = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1));
      const gap = Math.hypot(x - ax - (bx - ax) * share, y - ay - (by - ay) * share);
      if (gap < best) {
        best = gap;
        metres = trace.d[at - 1] + (trace.d[at] - trace.d[at - 1]) * share;
      }
    }
    return metres;
  };

  return (
    <div ref={area} className="stage">
      <canvas
        ref={canvas}
        className="stage-picture"
        // Its size is not known before the room has been measured.
        hidden={!room.width}
        style={{ width, height }}
        role="img"
        aria-label={label}
        onPointerDown={(event) => {
          if (event.button || !scene) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, tilt: scene.look.tilt, turn: scene.look.turn, moved: false };
        }}
        onPointerMove={(event) => {
          const from = drag.current;
          if (!from) return;
          const dx = event.clientX - from.x;
          const dy = event.clientY - from.y;
          if (!from.moved && Math.hypot(dx, dy) < 5) return;
          from.moved = true;
          setPose({ turn: from.turn - dx * 0.006, tilt: event.pointerType === "touch" ? from.tilt : clamp(from.tilt - dy * 0.005, 0, 1.12) });
        }}
        onPointerUp={(event) => {
          if (drag.current?.moved || as === "poster") return;
          const metres = under(event.clientX, event.clientY);
          if (metres !== null) onWalk(metres);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          if (!pose) return;
          // Once around is the same side again.
          const turn = Math.atan2(Math.sin(pose.turn), Math.cos(pose.turn));
          onTurn(Math.round(pose.tilt * 1000) / 1000, Math.round(turn * 1000) / 1000);
          setPose(null);
        }}
      />
      {children}
    </div>
  );
}
