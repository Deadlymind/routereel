// A small XML reader for GPS files. It walks over the text once and tells what
// it meets, instead of building a tree of a hundred thousand elements, and it
// can stop in between so that the page stays alive.
import { ToolError } from "./numbers";

type XmlListener = {
  open: (name: string, attribute: (name: string) => string | undefined) => void;
  text: (text: string) => void;
  close: (name: string) => void;
};

const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (text: string): string =>
  text.includes("&")
    ? text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex: string | undefined, decimal: string | undefined, name: string | undefined) => {
        if (name) return named[name] ?? whole;
        const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
      })
    : text;

const written: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
/** A text as it may stand in a file that this app writes. XML has no way to say a control character, so those are left out. */
export const asXml = (text: string): string => text.replace(/[^\P{Cc}\t\n\r]|[\uFFFE\uFFFF]/gu, "").replace(/[&<>"]/g, (sign) => written[sign] ?? sign);

/** Without the prefix of its namespace: gpxtpx:hr is hr. */
const local = (name: string): string => name.slice(name.indexOf(":") + 1);
const broken = () => new ToolError("Could not read this XML file.");

/** Walks through the text and yields, now and then, how many characters are done. */
export function* walkXml(text: string, listener: XmlListener, every = 400_000): Generator<number> {
  const open: string[] = [];
  let at = 0;
  let report = every;
  while (at < text.length) {
    if (at >= report) {
      yield at;
      report = at + every;
    }
    const tag = text.indexOf("<", at);
    if (tag < 0) break;
    if (tag > at) {
      const between = text.slice(at, tag);
      if (open.length && /\S/.test(between)) listener.text(decode(between));
    }
    const skip = (start: string, end: string): boolean => {
      if (!text.startsWith(start, tag)) return false;
      const found = text.indexOf(end, tag + start.length);
      at = found < 0 ? text.length : found + end.length;
      return true;
    };
    if (skip("<!--", "-->") || skip("<?", "?>")) continue;
    if (skip("<![CDATA[", "]]>")) {
      if (open.length) listener.text(text.slice(tag + 9, at - 3));
      continue;
    }
    // Definitions of own entities have no place in a GPS file, and can be made to explode.
    if (text.startsWith("<!", tag)) throw broken();

    // A ">" may stand inside the quotes of an attribute.
    let end = tag + 1;
    let quote = 0;
    for (; end < text.length; end += 1) {
      const sign = text.charCodeAt(end);
      if (quote) {
        if (sign === quote) quote = 0;
      } else if (sign === 34 || sign === 39) quote = sign;
      else if (sign === 62) break;
    }
    // Some devices lose the end of a file when their battery dies. What came before is still good.
    if (end >= text.length) break;
    at = end + 1;
    if (text.charCodeAt(tag + 1) === 47) {
      const name = local(text.slice(tag + 2, end).trim());
      if (open.pop() !== name) throw broken();
      listener.close(name);
      continue;
    }
    const empty = text.charCodeAt(end - 1) === 47;
    const inside = text.slice(tag + 1, empty ? end - 1 : end);
    const space = inside.search(/\s/);
    const whole = space < 0 ? inside : inside.slice(0, space);
    if (!/^[\p{L}_]/u.test(whole)) throw broken();
    const name = local(whole);
    listener.open(name, (wanted) => {
      if (space < 0) return undefined;
      const found = new RegExp(`(?:^|\\s)(?:[\\w-]+:)?${wanted}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(inside.slice(space));
      return found ? decode(found[1] ?? found[2]) : undefined;
    });
    if (empty) listener.close(name);
    else open.push(name);
  }
  yield text.length;
}
