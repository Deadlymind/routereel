# RouteReel

[Open RouteReel](https://routereel.deadlymind.com) · [More free tools](https://deadlymind.com/en/loadout)

Animate a GPS route and export a replay. Load a track, choose how the journey looks and record the animation.

## Running locally

Use Node.js 26.15.1 and npm 12. Run `npm ci` and `npm run dev`, then open http://localhost:3000.

## Quality checks

Run `npm run check` for Biome lint, strict TypeScript, Vitest and a production static build. The tool and its tests live in `src/tool`. The shell, metadata and theme live in `src/app`.

## Privacy and deployment

All processing happens in the browser. There is no application server, account, analytics SDK or file upload. Fonts ship with the site. Shared or downloaded files may contain your content.

Serve the contents of `out/` at the website root. On a push to main, GitHub Actions checks the project and publishes the static site archive and SHA-256 checksum to the live release. No deployment secrets are needed.
