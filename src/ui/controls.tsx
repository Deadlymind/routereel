"use client";
import { type KeyboardEvent, type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { clamp } from "@/engine/numbers";
import "./controls.css";

/** Arrow keys belong to the control that has the focus, not to the shortcuts of the page. */
export const keepArrows = (event: KeyboardEvent): void => {
  if (/^(Arrow|Page|Home|End)/.test(event.key)) event.stopPropagation();
};

type TrailProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Written behind the number: "m", "s", "°". */
  unit?: string;
  onChange: (value: number) => void;
  disabled?: boolean;
  hint?: ReactNode;
};

/** A slider with a number field beside it. */
export function Trail({ label, value, min, max, step = 1, unit, onChange, disabled, hint }: TrailProps) {
  const id = useId();
  // While somebody types, the field may hold something that is not a number yet.
  const [typing, setTyping] = useState<string | null>(null);
  const digits = step < 1 ? (String(step).split(".")[1]?.length ?? 1) : 0;
  const shown = Number(value.toFixed(digits));
  // A number that changes elsewhere, by undo or by turning the map, takes the place of what was typed. Leaving the field must not put the old one back.
  const last = useRef(shown);
  const own = useRef(false);
  useLayoutEffect(() => {
    if (last.current !== shown && !own.current) setTyping(null);
    last.current = shown;
    own.current = false;
  });
  const take = (text: string) => {
    const wanted = Number(text.replace(",", "."));
    if (!text.trim() || !Number.isFinite(wanted)) return;
    const next = clamp(Number((Math.round(wanted / step) * step).toFixed(digits)), min, max);
    if (next === shown) return;
    own.current = true;
    onChange(next);
  };
  /** Somebody who only passes through the field has not changed anything. */
  const finish = () => {
    if (typing !== null) take(typing);
    setTyping(null);
  };
  return (
    <div className="trail">
      <div className="trail-head">
        <label htmlFor={id}>{label}</label>
        <span className="trail-number">
          <input
            type="number"
            inputMode="decimal"
            aria-label={label}
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            value={typing ?? shown}
            onChange={(event) => {
              setTyping(event.target.value);
              const wanted = Number(event.target.value);
              if (event.target.value && wanted >= min && wanted <= max) take(event.target.value);
            }}
            onBlur={finish}
            onKeyDown={(event) => {
              if (event.key === "Enter") finish();
            }}
          />
          {unit}
        </span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={shown} disabled={disabled} style={{ "--at": `${((clamp(shown, min, max) - min) / (max - min)) * 100}%` } as React.CSSProperties} onKeyDown={keepArrows} onChange={(event) => onChange(event.target.valueAsNumber)} />
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

type ChoiceProps<T extends string> = {
  label: string;
  /** Show the label only to screen readers, when the place makes it clear. */
  quiet?: boolean;
  value: T;
  options: readonly { value: T; text: ReactNode; name?: string; disabled?: boolean }[];
  onChange: (value: T) => void;
  wide?: boolean;
};
export function Choice<T extends string>({ label, quiet, value, options, onChange, wide }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className={quiet ? "away" : undefined}>{label}</legend>
      <div className={wide ? "cells wide" : "cells"}>
        {options.map((option) => (
          <label key={option.value} title={option.name}>
            <input type="radio" name={name} value={option.value} checked={option.value === value} disabled={option.disabled} aria-label={option.name} onKeyDown={keepArrows} onChange={() => onChange(option.value)} />
            {option.text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Check({ checked, onChange, children, hint, disabled }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>{children}</span>
      {hint && <small>{hint}</small>}
    </label>
  );
}
