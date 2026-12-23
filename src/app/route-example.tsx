"use client";

import { useEffect, useRef } from "react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { defaults, routeText, settings } from "../tool/presentation";
import { demo, project, render } from "../tool/route";
import { product } from "./product";

export function RouteExample() {
  const lang = useLocale();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const path = project(demo());
    const look = settings(defaults, true);
    const text = routeText(lang, path, look.unit);
    const paint = () =>
      render(ctx, canvas.width, canvas.height, path, 0.64, look, text);
    paint();
    let active = true;
    if (document.fonts.status === "loading") {
      void document.fonts.ready.then(() => {
        if (active) paint();
      });
    }
    return () => {
      active = false;
    };
  }, [lang]);

  // Keep the static English preview for the initial server render.
  if (lang === "en") {
    return (
      <img
        src="/example.jpg"
        alt={product.headline}
        width="1360"
        height="765"
        fetchPriority="high"
      />
    );
  }
  return (
    <canvas
      ref={ref}
      role="img"
      translate="no"
      aria-label={t(product.headline)}
      width={1360}
      height={765}
    />
  );
}
