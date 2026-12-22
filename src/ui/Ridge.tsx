"use client";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { clamp } from "@/engine/numbers";
import "./ridge.css";

type Props = {
  /** Heights at even distances along the way, from 0 to 1. */
  heights: ArrayLike<number>;
  /** Share of the way, from 0 to 1. */
  at: number;
  onSeek: (at: number) => void;
  onGrab?: (grabbed: boolean) => void;
  /** What Space does while the ridge has the focus. */
  onToggle?: () => void;
  label: string;
  valueText: string;
  /** Pixels between the foot and the highest summit. */
  tall: number;
  /** Written on the boards of the signpost, from top to bottom. */
  boards?: readonly string[];
  children?: ReactNode;
};

/** How high the ridge is at a share of the way, from 0 to 1. */
export function ridgeAt(heights: ArrayLike<number>, at: number): number {
  const spot = clamp(at) * (heights.length - 1);
  const index = Math.min(heights.length - 2, Math.floor(spot));
  return heights[index] + (heights[index + 1] - heights[index]) * (spot - index);
}

/** The elevation profile as a slider. It runs from left to right in every language, like the map above it. */
export function Ridge({ heights, at, onSeek, onGrab, onToggle, label, valueText, tall, boards, children }: Props) {
  const self = useRef<HTMLDivElement>(null);
  const [turned, setTurned] = useState(false);
  const line = useMemo(() => {
    let path = "";
    for (let index = 0; index < heights.length; index += 1) path += `${index ? "L" : "M"}${((index / (heights.length - 1)) * 1000).toFixed(1)} ${(100 - heights[index] * 100).toFixed(2)}`;
    return path;
  }, [heights]);

  const seek = (x: number) => {
    const box = self.current?.getBoundingClientRect();
    if (box?.width) onSeek(clamp((x - box.left) / box.width));
  };
  // The boards change sides before they run off the edge, and only change back when there is room again.
  const flip = at > (turned ? 0.68 : 0.8);
  if (flip !== turned) setTurned(flip);

  return (
    <div
      ref={self}
      className="ridge"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(at * 100)}
      aria-valuetext={valueText}
      style={{ "--at": `${at * 100}%`, "--up": `${ridgeAt(heights, at) * tall}px`, "--tall": `${tall}px` } as React.CSSProperties}
      onPointerDown={(event) => {
        if (event.button || (event.target as HTMLElement).closest("button")) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        onGrab?.(true);
        seek(event.clientX);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) seek(event.clientX);
      }}
      onLostPointerCapture={() => onGrab?.(false)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
        const small = event.shiftKey ? 0.05 : 0.01;
        const next = { ArrowLeft: at - small, ArrowDown: at - small, ArrowRight: at + small, ArrowUp: at + small, PageDown: at - 0.1, PageUp: at + 0.1, Home: 0, End: 1 }[event.key];
        if (next !== undefined) onSeek(clamp(next));
        else if (event.key === " " && onToggle) onToggle();
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="ridge-land" d={`${line}V101H0Z`} />
        <path className="ridge-edge" d={line} />
      </svg>
      <svg className="walked" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="ridge-rim" d={line} />
        <path className="ridge-walked" d={line} />
      </svg>
      {children}
      {boards && (
        <div className={turned ? "sign left" : "sign"} aria-hidden="true" data-user-content="">
          <span className="sign-post" />
          <span className="sign-boards">
            {boards.map((text, index) => (
              <span key={`board-${index + 1}`} className="sign-board">
                {text}
              </span>
            ))}
          </span>
        </div>
      )}
      <span className="ridge-dot" aria-hidden="true" />
    </div>
  );
}
