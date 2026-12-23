![RouteReel: a trail map with a red route, the elevation profile along the bottom edge, and the headline “Turn your GPS route into a film”](.github/screenshot.jpg)

# RouteReel

**[routereel.deadlymind.com](https://routereel.deadlymind.com)**

RouteReel turns the GPS file of a hike, run or ride into a film of the way: a marker walks along a drawn trail map, the elevation profile runs along below, and your photos appear where you took them. It works in the browser, without an account and without uploading anything.

## What it can do

- **Opens what watches and apps hand out:** GPX, TCX, FIT, KML, KMZ and GeoJSON, also inside a ZIP or `.gz`, up to 25 MB and 250,000 points for one track.
- **Hides where you live:** everything within 200 metres of the start and the finish is cut out of the preview, the video, the poster and the saved route. It is on by default, and the radius goes from 50 metres to 2 kilometres.
- **Draws the land:** a flat hiking map with contour lines, or a relief of paper layers that you turn and tilt. Five map colours, lakes, names, distance marks.
- **Tells the tour:** distance, height, pace or speed, heart rate and time on screen, in kilometres or miles, with contour lines at round metres or round feet to match. The line can be coloured by slope, speed, height or heart rate, with a legend that shows where each colour is.
- **Places photos** by their position or their time, or wherever you drag them on the elevation profile. The marker stops at each one, and the camera glides aside to make room for it.
- **Races two tracks** of the same place against each other. The video shows the gap at every moment, the poster both times.
- **Saves a video** as MP4 or WebM from 720p to 4K, in four shapes, 3 to 60 seconds long; **a poster** as PNG for A4, A3 or A2, or as SVG; a single picture; and the route without its ends as GPX.
- Undo and redo, a draft that survives closing the tab, keyboard control, light and dark, phones, 20 languages, and it opens without a connection after the first visit.

## Privacy

Files are read, drawn and saved in the tab. There is no server that could receive them, no analytics and no map provider that would learn where you were. The browser keeps the last piece of work, with the complete route in it, until you clear it on the [privacy page](https://routereel.deadlymind.com/privacy/). The one cookie there is remembers the design if you change it.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and this new one. The button in the header changes between them, and a cookie remembers the choice. The branch `new-design` holds the finished state of the new design, [`main`](https://github.com/Deadlymind/routereel/tree/main) the classic one. `.github/workflows/publish.yml` on `main` builds both and publishes them together, and `src/design/` explains how the change works. The classic design keeps nothing of the work, so there is nothing to carry over.

## How it is built

Next.js as a static export, React and strict TypeScript. The engine in `src/engine` has no dependencies and knows nothing about React.

- **A map without a map server.** The only heights around are those in the file. `land.ts` bends fractal noise until it passes through them, cuts the result into plates with marching squares, and says honestly in the interface that the land is a guess.
- **One drawing code, two surfaces.** Screen, video and PNG go to a canvas, the poster goes to an SVG document with real text in it. Both implement the seven methods of `surface.ts`.
- **A camera without a vanishing point.** In a parallel projection every contour keeps its shape and is only squeezed and shifted, so the land is drawn ahead of time, once for the whole route and once from close by, and the camera only moves these pictures (`plates.ts`).
- **Cutting before anything else.** `route.ts` works out where the line enters and leaves the hidden circles and hands on only the rest. Heights, times and pulse are read after that, and only where the line may be seen: nothing that is smoothed or filled in later can carry a value out of a circle. The circles sit off centre, so that their middle gives nothing away, and they are widened by that offset and by the stretch of the map towards the poles, so that the promised radius always holds.
- **Films frame by frame.** WebCodecs encodes H.264 or VP9; `film/mp4.ts` and `film/webm.ts` write the files. Nothing is recorded in real time, so a slow computer takes longer but drops nothing. Browsers without an encoder fall back to recording.
- **Readers of its own** for XML (a pull parser that pauses to keep the page alive), FIT, ZIP and EXIF.

```
src/engine     reading, privacy, land, drawing, video: plain TypeScript
src/map        the bridge between the engine and React
src/editor     the workspace
src/home       the front page
src/ui         controls that look like trails
src/kit        what all Loadout apps share: commands, drafts, hand-over between apps
e2e            the tests in a real browser
```

## Development

Node.js 26.15.1.

```
npm ci
npm run dev       # http://localhost:3000
npm run check     # lint, types, unit tests and the static build in out/
npm run e2e       # Playwright against the built site
```

A push to `main` builds both designs, tries them in a browser and publishes them. Every other branch is checked in Chrome, with pictures of every page.

RouteReel is one of the apps of [Loadout](https://deadlymind.com/en/loadout).
