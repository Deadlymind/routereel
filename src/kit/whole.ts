"use client";
// Words in one piece. In other languages a headline can have a word that is longer than its line: "Confidentiality"
// has 15 letters, in Russian it has 18. Browsers then break it anywhere, most of them without a hyphen, or put its
// question mark on a line of its own. Here such a headline gets the few pixels it lacks where the page has them, and
// otherwise it becomes smaller, just so that its longest word fits.
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useLocale } from "../use-locale";

/** On wider pages only large headlines count: in a small one a hyphen does no harm, and headings side by side keep one size. */
const phone = 520;
const large = 32;
/** Smaller than this part of its size a headline does not become, a very large one not smaller than 20 px. Then a long word has to break after all. */
const least = 0.55;
const floor = 20;
const all = "h1, h2, h3, h4";
const theirs = "[data-user-content], [contenteditable], [data-export], [data-preview], [translate=no]:not(html), svg";

/** How large a headline may be: its size now, the room for it, the width of what is in it, and its size at first. */
export function sizeFor(size: number, room: number, width: number, first = size): number {
  if (!(room > 0) || width <= room + 0.5) return size;
  return Math.max(Math.floor((size * room * 10) / width) / 10, Math.round(Math.min(first * least, floor) * 10) / 10);
}

/** Whether a word, with the sign that closes it, stands on two lines. Chinese, Japanese and Korean may break between any two signs. */
function torn(head: HTMLElement): boolean {
  const texts = document.createTreeWalker(head, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let text = texts.nextNode(); text; text = texts.nextNode()) {
    for (const word of (text.textContent ?? "").matchAll(/[\p{L}\p{M}]{4,}[.,:;!?…»”’)\]؟،؛۔।]*/gu)) {
      if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word[0])) continue;
      range.setStart(text, word.index);
      range.setEnd(text, word.index + word[0].length);
      const lines = range.getClientRects();
      if (lines.length > 1 && lines[lines.length - 1].top - lines[0].top > lines[0].height * 0.4) return true;
    }
  }
  return false;
}

function fit(language: string): void {
  const page = document.documentElement;
  // A size that glides to its new value would be measured on the way there.
  page.dataset.wholeStill = "";
  measure(page, language);
  void page.offsetWidth;
  delete page.dataset.wholeStill;
}

function measure(page: HTMLElement, language: string): void {
  for (const head of document.querySelectorAll<HTMLElement>("[data-whole-size], [data-whole-room]")) {
    head.style.removeProperty("--whole-size");
    head.style.removeProperty("--whole-room");
    delete head.dataset.wholeSize;
    delete head.dataset.wholeRoom;
  }
  if (language === "en") return;
  const wide = window.innerWidth > phone;
  // What already sticks out, such as a name in one line that ends in dots, is meant to.
  const heads = [...document.querySelectorAll<HTMLElement>(all)].filter((head) => head.clientWidth > 2 && head.scrollWidth <= head.clientWidth + 1 && !head.closest(theirs) && (!wide || Number.parseFloat(getComputedStyle(head).fontSize) >= large));
  const first = new Map(heads.map((head) => [head, Number.parseFloat(getComputedStyle(head).fontSize)]));
  // More than one look: a headline's own width can depend on its size, browsers tell widths in whole pixels, and
  // letters do not shrink evenly. What is still torn becomes a little smaller again.
  for (let look = 0, open = heads; look < 7 && open.length; look++) {
    const rooms = open.map((head) => head.clientWidth);
    const broken = open.map(torn);
    // While this mark is there, words do not break, and stick out where they are too long: see kit.css.
    page.dataset.whole = "";
    const found = open.map((head) => {
      const { fontSize, maxWidth } = getComputedStyle(head);
      return { head, size: Number.parseFloat(fontSize), width: Math.max(head.scrollWidth, head.clientWidth), measured: maxWidth !== "none" && maxWidth !== "100%" };
    });
    delete page.dataset.whole;
    open = found.flatMap(({ head, size, width, measured }, i) => {
      const wanted = broken[i] ? Math.max(width, rooms[i] * 1.012) : width;
      const next = sizeFor(size, rooms[i], wanted, first.get(head) ?? size);
      if (next >= size) return [];
      // "Never wider than 12 letters" shrinks together with the letters, so the word would never fit. Such a headline
      // first becomes as wide as its longest word, as far as its place allows.
      if (measured && head.dataset.wholeRoom === undefined) {
        head.style.setProperty("--whole-room", `min(100%, ${Math.ceil(wanted) + 1}px)`);
        head.dataset.wholeRoom = "";
      } else {
        head.style.setProperty("--whole-size", `${next}px`);
        head.dataset.wholeSize = "";
      }
      return [head];
    });
  }
}

/** Mounted once, by <Kit>. */
export function useWholeWords(): void {
  const language = useLocale();
  const at = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: another language or page has other headlines
  useEffect(() => {
    let frame = 0;
    let width = window.innerWidth;
    let gone = false;
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit(language));
    };
    const turned = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      soon();
    };
    // Now, before the words are drawn for the first time, and again with the right letters.
    fit(language);
    soon();
    void document.fonts?.ready.then(() => gone || soon());
    window.addEventListener("resize", turned);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", turned);
    };
  }, [language, at]);
}
