"use client";
import { useEffect, useRef } from "react";
import type { Photograph } from "@/engine/surface";

/** A photo cut to the square it is shown in. */
export function PhotoView({ photo, size = 88 }: { photo: Photograph; size?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const brush = canvas.current?.getContext("2d");
    if (!brush || !photo.bitmap) return;
    const side = Math.min(photo.width, photo.height);
    brush.imageSmoothingQuality = "high";
    brush.drawImage(photo.bitmap, (photo.width - side) / 2, (photo.height - side) / 2, side, side, 0, 0, size, size);
  }, [photo, size]);
  return <canvas ref={canvas} className="photo-view" width={size} height={size} aria-hidden="true" />;
}
