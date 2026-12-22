import { pageMetadata } from "../product";
import { Guess } from "./Guess";
import { KeyList } from "./KeyList";
import "../pages.css";

export const metadata = pageMetadata("/guide/", "How it works", "Where to find the GPS file of your tour, what RouteReel keeps back, how the land under the route is made, and which files come out.");

const sources = [
  { name: "Garmin Connect", how: "Open the activity on the website, press the gear and choose “Export to GPX” or “Export Original”." },
  { name: "Strava", how: "Open your activity on the website, press the three dots and choose “Export GPX”." },
  { name: "Komoot", how: "Open the tour on the website and choose “Download GPX” in its menu." },
  { name: "Apple Watch", how: "In the Health app on the phone, press your picture and choose “Export All Health Data”. Unpack the archive: your tours lie in its folder “workout-routes”." },
  { name: "Polar, Suunto, Coros, Wahoo", how: "Open the training in the app or on the website and export it as GPX, TCX or FIT." },
] as const;

export default function Page() {
  return (
    <>
      <header className="page-head">
        <h1>From the file to the film</h1>
        <p>Four stops. The first one is the hardest, because your tour lies in somebody else’s app.</p>
      </header>
      <ol className="page-body way">
        <li id="files">
          <span className="blaze" aria-hidden="true" />
          <h2>Get your file out</h2>
          <div className="way-text">
            <p>Nearly every watch and tracking app lets you download a recorded tour. Look here first:</p>
            <dl className="sources">
              {sources.map(({ name, how }) => (
                <div key={name}>
                  <dt translate="no">{name}</dt>
                  <dd>{how}</dd>
                </div>
              ))}
            </dl>
            <p>Menus change. If one of these is gone, look for “Export”, “Download” or “Original”.</p>
          </div>
        </li>
        <li>
          <span className="blaze" aria-hidden="true" />
          <h2>Check what stays hidden</h2>
          <div className="way-text">
            <p>Everything within 200 metres of the start and the finish is left out, on the screen and in every file you save. Where houses are few, 200 metres may point at only one of them. Make the circles larger there.</p>
          </div>
        </li>
        <li>
          <span className="blaze" aria-hidden="true" />
          <h2>Make it look like your day</h2>
          <div className="way-text">
            <p>Choose the map colours, colour the line by slope, pace, height or heart rate, and drag the map until your mountain shows its better side.</p>
            <p>Drop your photos onto the page. The place or the time inside each file puts it on the route, and the marker stops there to show it.</p>
          </div>
        </li>
        <li>
          <span className="blaze" aria-hidden="true" />
          <h2>Take it home</h2>
          <div className="way-text">
            <p>Pick a shape, wide for screens or tall for phones, and save the video. It is written picture by picture: a slow computer takes longer, but it leaves nothing out. The same route also makes a poster.</p>
            <a className="board" href="/editor/">
              Open the editor
            </a>
          </div>
        </li>
      </ol>
      <Guess />
      <div className="page-body columns">
        <div>
          <h2>What goes in and out</h2>
          <dl className="pairs">
            <div>
              <dt>Routes</dt>
              <dd translate="no">GPX, TCX, FIT, KML, KMZ, GeoJSON</dd>
            </div>
            <div>
              <dt>Packed routes</dt>
              <dd translate="no">ZIP, GZ</dd>
            </div>
            <div>
              <dt>Largest file</dt>
              <dd translate="no">25 MB</dd>
            </div>
            <div>
              <dt>Photos</dt>
              <dd>JPEG, PNG, WebP, and what else your browser opens</dd>
            </div>
            <div>
              <dt>Video</dt>
              <dd>MP4 or WebM, 720p to 4K, 3 to 60 seconds</dd>
            </div>
            <div>
              <dt>Poster</dt>
              <dd>PNG for A4, A3 or A2, or SVG for any size</dd>
            </div>
            <div>
              <dt>Route without its ends</dt>
              <dd translate="no">GPX</dd>
            </div>
          </dl>
        </div>
        <div>
          <h2>Keys in the editor</h2>
          <KeyList />
        </div>
      </div>
    </>
  );
}
