// Only explicit application messages can be looked up. Native exceptions may
// contain file data or browser diagnostics in an unrelated language.
export class ToolError extends Error {}

export function download(blob: Blob, name: string) {
  if (!blob.size)
    throw new ToolError("The browser returned an empty file. Try another format.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const clamp = (n: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, n));
export function playbackText(lang: string) {
  const minutes = new Intl.NumberFormat(lang);
  const seconds = new Intl.NumberFormat(lang, {
    minimumIntegerDigits: 2,
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const percent = new Intl.NumberFormat(lang, { style: "percent" });
  return {
    timecode: (time: number) =>
      minutes.format(Math.floor(time / 60)) + ":" +
      seconds.format((Math.floor(time * 10) % 600) / 10),
    percent: percent.format,
  };
}

export const message = (
  e: unknown,
  fallback = "The browser could not process that file.",
) => e instanceof ToolError ? e.message : fallback;
