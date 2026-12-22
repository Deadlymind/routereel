// The typefaces of the page, for use on a canvas. They have to be there before
// anything is drawn, because a canvas does not redraw itself when they arrive.

/** The names of the typefaces, as the style sheet knows them. */
export function mapFamily(): string {
  const own = getComputedStyle(document.documentElement).getPropertyValue("--font-park").trim();
  return `${own ? `${own}, ` : ""}"Loadout Script", system-ui, sans-serif`;
}

const samples: Record<string, string> = { ar: "ا", ur: "ا", hi: "अ", bn: "অ" };
export async function fontsReady(lang: string): Promise<void> {
  const own = mapFamily().split(",")[0];
  const script = samples[lang];
  // A typeface that cannot be loaded must not keep the map from being drawn.
  await Promise.allSettled([document.fonts.load(`800 40px ${own}`), document.fonts.load(`600 40px ${own}`, "ğ"), ...(script ? [document.fonts.load('600 40px "Loadout Script"', script)] : [])]);
}
