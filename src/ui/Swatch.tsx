import { type SheetName, sheets } from "@/engine/sheets";

/** A small piece of a map in one of the colours: three layers, the ridge, the route. */
export function Swatch({ sheet }: { sheet: SheetName }) {
  const { tints, line, route, casing, ridge } = sheets[sheet];
  return (
    <svg className="swatch" viewBox="0 0 64 44" aria-hidden="true" focusable="false">
      <path fill={tints[1]} d="M0 0h64v44H0z" />
      <path fill={tints[2]} stroke={line} strokeWidth="1" d="M-2 30C8 24 14 27 20 19S30 6 42 8s14 10 24 8V-2H-2z" />
      <path fill={tints[3]} stroke={line} strokeWidth="1" d="M22 -2c2 8 10 7 17 5S58 5 66 1V-2z" />
      <path fill="none" stroke={casing} strokeWidth="6" strokeLinecap="round" d="M9 25c8-3 9-13 19-13s10 9 26 4" />
      <path fill="none" stroke={route} strokeWidth="3.4" strokeLinecap="round" d="M9 25c8-3 9-13 19-13s10 9 26 4" />
      <path fill={ridge} d="M0 44V38l12-4 9 3 13-8 9 5 11-3 10 5v8z" />
    </svg>
  );
}
