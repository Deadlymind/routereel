import type { Metadata, Viewport } from "next";
import { National_Park } from "next/font/google";
import { DesignArrives } from "@/design/arrive";
import { Arrive } from "@/kit/Arrive";
import { Shell } from "@/shell/Shell";
import { LanguageRuntime } from "./language";
import { product } from "./product";
import "./globals.css";

// Drawn after the routed wooden signs of the American national parks.
const park = National_Park({ subsets: ["latin"], display: "swap", variable: "--font-park" });

export const metadata: Metadata = {
  metadataBase: new URL(product.url),
  title: `${product.name}: ${product.headline}`,
  description: product.about,
  alternates: { canonical: "/" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }], apple: "/icons/apple.png" },
  openGraph: {
    title: product.name,
    description: product.headline,
    url: product.url,
    siteName: product.name,
    type: "website",
    images: [{ url: "/social/en.png", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", images: ["/social/en.png"] },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e3ead9" },
    { media: "(prefers-color-scheme: dark)", color: "#12221b" },
  ],
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={park.variable} suppressHydrationWarning>
      <head>
        <DesignArrives here="new" />
      </head>
      <body>
        <Arrive />
        <Shell>{children}</Shell>
        <LanguageRuntime />
      </body>
    </html>
  );
}
