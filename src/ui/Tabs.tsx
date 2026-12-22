"use client";
import type { LucideIcon } from "lucide-react";
import { type KeyboardEvent, useRef } from "react";
import "./tabs.css";

export type Tab<T extends string> = { readonly id: T; readonly text: string; readonly icon: LucideIcon; /** Something in there wants to be seen. */ readonly count?: number };
type Props<T extends string> = { label: string; tabs: readonly Tab<T>[]; value: T; onChange: (value: T) => void; panel: string };

/** Index tabs, as on the edge of a guidebook. One stop for the Tab key, the arrows go from one to the next. */
export function Tabs<T extends string>({ label, tabs, value, onChange, panel }: Props<T>) {
  const list = useRef<HTMLDivElement>(null);
  const press = (event: KeyboardEvent) => {
    const at = tabs.findIndex((tab) => tab.id === value);
    const back = document.documentElement.dir === "rtl" ? "ArrowRight" : "ArrowLeft";
    const on = back === "ArrowLeft" ? "ArrowRight" : "ArrowLeft";
    const next = { [back]: at - 1, [on]: at + 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    const { id } = tabs[(next + tabs.length) % tabs.length];
    onChange(id);
    list.current?.querySelector<HTMLElement>(`[data-tab="${id}"]`)?.focus();
  };
  return (
    <div ref={list} className="tabs" role="tablist" aria-label={label}>
      {tabs.map(({ id, text, icon: Icon, count }) => (
        <button key={id} type="button" role="tab" id={`${panel}-${id}`} data-tab={id} aria-selected={id === value} aria-controls={panel} tabIndex={id === value ? 0 : -1} onClick={() => onChange(id)} onKeyDown={press}>
          <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
          <span>{text}</span>
          {count ? (
            <span className="tab-count" aria-hidden="true" data-user-content="">
              {count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
