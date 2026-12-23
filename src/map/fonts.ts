// The typefaces of the page, for use on a canvas and in the SVG poster. They
// have to be there before anything is drawn, because a canvas does not redraw
// itself when they arrive.

const scripts = "Loadout Script";
const own = (): string => getComputedStyle(document.documentElement).getPropertyValue("--font-park").split(",")[0].trim().replace(/^["']|["']$/g, "");

/** The names of the typefaces, as the style sheet knows them. */
export function mapFamily(): string {
  const name = own();
  return `${name ? `"${name}", ` : ""}"${scripts}", system-ui, sans-serif`;
}

const samples: Record<string, string> = { ar: "ا", ur: "ا", hi: "अ", bn: "অ" };
export async function fontsReady(lang: string): Promise<void> {
  const name = own();
  const script = samples[lang];
  // A typeface that cannot be loaded must not keep the map from being drawn.
  await Promise.allSettled([document.fonts.load(`800 40px "${name}"`), document.fonts.load(`600 40px "${name}"`, "ğ"), ...(script ? [document.fonts.load(`600 40px "${scripts}"`, script)] : [])]);
}

/** Whether a unicode-range of a style sheet holds one of these characters. */
export function covers(range: string, text: string): boolean {
  if (!range) return true;
  const spans = range.split(",").map((part) => {
    const [from, to] = part.trim().replace(/^U\+/i, "").split("-");
    return from.includes("?") ? [Number.parseInt(from.replaceAll("?", "0"), 16), Number.parseInt(from.replaceAll("?", "f"), 16)] : [Number.parseInt(from, 16), Number.parseInt(to ?? from, 16)];
  });
  for (const sign of text) {
    const code = sign.codePointAt(0) ?? 0;
    if (code > 32 && spans.some(([from, to]) => code >= from && code <= to)) return true;
  }
  return false;
}

export const asAddress = (blob: Blob): Promise<string> =>
  new Promise((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => failed(reader.error);
    reader.readAsDataURL(blob);
  });

/** @font-face rules with the typefaces inside, for a file that has to look the same everywhere. Only the parts the text needs. */
export async function facesFor(text: string): Promise<string> {
  const name = own();
  const wanted: Promise<string>[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      // A style sheet of an extension, which this page may not read.
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const family = rule.style.getPropertyValue("font-family").trim().replace(/^["']|["']$/g, "");
      const range = rule.style.getPropertyValue("unicode-range");
      const address = /url\(["']?([^"')]+)["']?\)/.exec(rule.style.getPropertyValue("src"))?.[1];
      if ((family !== name && family !== scripts) || !address || !covers(range, text)) continue;
      const weight = rule.style.getPropertyValue("font-weight") || "400";
      wanted.push(
        (async () => {
          const file = new URL(address, sheet.href ?? location.href);
          // Under names without a fingerprint each of the two designs has files of its own.
          if (!file.pathname.startsWith("/_next/static/")) file.searchParams.set("look", "new");
          const answer = await fetch(file, { credentials: "omit" });
          if (!answer.ok) return "";
          const inside = await asAddress(new Blob([await answer.arrayBuffer()], { type: "font/woff2" }));
          return `@font-face{font-family:"${family === name ? "National Park" : scripts}";font-weight:${weight};src:url(${inside}) format("woff2");${range ? `unicode-range:${range}` : ""}}`;
        })(),
      );
    }
  }
  const made = await Promise.allSettled(wanted);
  return made.map((one) => (one.status === "fulfilled" ? one.value : "")).join("");
}
export const posterFamily = `"National Park", "${scripts}", system-ui, sans-serif`;
