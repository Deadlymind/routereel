"use client";
import { LockKeyhole, Menu, Moon, Sun, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { useRef } from "react";
import { LanguageMenu } from "@/app/language";
import { product } from "@/app/product";
import { DesignSwitch } from "@/design/DesignSwitch";
import { Kit, LoadoutButton } from "@/kit";
import { ridgePath } from "./ridge-path";
import "./shell.css";

const pages = [
  { href: "/editor/", title: "Editor" },
  { href: "/guide/", title: "How it works" },
  { href: "/faq/", title: "FAQ" },
  { href: "/privacy/", title: "Privacy" },
] as const;

function Frame({ children }: { children: React.ReactNode }) {
  const menu = useRef<HTMLDialogElement>(null);
  const { resolvedTheme, setTheme } = useTheme();
  const here = usePathname().replace(/\/?$/, "/");
  const links = pages.map(({ href, title }) => (
    <a key={href} href={href} aria-current={here === href ? "page" : undefined}>
      {title}
    </a>
  ));
  return (
    <>
      <a href="#content" className="skip">
        Skip to content
      </a>
      <header className={here === "/" ? "site-head over" : "site-head"}>
        <a href="/" className="site-name" translate="no" aria-label={product.name}>
          {/* Not /icon.svg: under that address the browser keeps the icon of the classic design. */}
          <img src={`/kit/icons/${product.id}.svg`} alt="" width={34} height={34} />
          {product.name}
        </a>
        <nav className="site-nav" aria-label="Pages">
          {links}
        </nav>
        <DesignSwitch here="new" />
        <LanguageMenu />
        <button type="button" className="head-button" aria-label="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          <Sun className="sun" size={20} strokeWidth={2} aria-hidden="true" />
          <Moon className="moon" size={20} strokeWidth={2} aria-hidden="true" />
        </button>
        <button type="button" className="head-button site-menu" aria-label="Menu" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}>
          <Menu size={22} strokeWidth={2} aria-hidden="true" />
        </button>
        <LoadoutButton />
      </header>
      <main id="content" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-foot">
        <svg className="foot-ridge" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={`${ridgePath}V101H0Z`} />
        </svg>
        <p>
          <LockKeyhole size={17} strokeWidth={2} aria-hidden="true" />
          <span>Files stay on your device</span>
        </p>
        <a href="/privacy/">Privacy</a>
        <a href="/faq/">FAQ</a>
        <a href={product.source} target="_blank" rel="noreferrer">
          Source on GitHub
        </a>
        <a href="https://deadlymind.com/en/loadout" translate="no">
          Loadout
        </a>
      </footer>
      <dialog
        ref={menu}
        className="menu-sheet"
        aria-label="Menu"
        onClick={(event) => {
          if (event.target === menu.current || (event.target as HTMLElement).closest("a")) menu.current?.close();
        }}
        onKeyDown={() => undefined}
      >
        <div className="menu-top">
          <strong translate="no">{product.name}</strong>
          <button type="button" className="head-button" aria-label="Close" onClick={() => menu.current?.close()}>
            <X size={22} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        <nav className="menu-list" aria-label="Pages">
          <a href="/" aria-current={here === "/" ? "page" : undefined}>
            Home
          </a>
          {links}
        </nav>
        <DesignSwitch here="new" row />
      </dialog>
      <Kit app={product.id} pages={[{ href: "/", title: "Home" }, ...pages]} />
    </>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange>
      <Frame>{children}</Frame>
    </ThemeProvider>
  );
}
