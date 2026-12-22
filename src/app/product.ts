export const product = {
  name: "RouteReel",
  id: "routereel",
  headline: "Turn your GPS route into a film",
  about: "Open the file from your watch or phone. RouteReel draws the land under it, sends a marker along the way and saves the walk as a video, without uploading anything.",
  url: "https://routereel.deadlymind.com",
  source: "https://github.com/Deadlymind/routereel",
} as const;

/** The search and share texts of a page. */
export function pageMetadata(path: string, title: string, description: string = product.about) {
  return {
    title: `${title} · ${product.name}`,
    description,
    alternates: { canonical: path },
    openGraph: { title: `${title} · ${product.name}`, description, url: path, siteName: product.name, type: "website" as const, images: [{ url: "/social/en.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image" as const, images: ["/social/en.png"] },
  };
}
