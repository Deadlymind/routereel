import { DesignNote } from "@/design/DesignSwitch";
import { pageMetadata } from "../product";
import { SavedWork } from "./SavedWork";
import "../pages.css";

export const metadata = pageMetadata("/privacy/", "Privacy", "RouteReel works in your browser and has no server that could receive a file. What this browser keeps, what is in a saved file, and how to clear everything.");

export default function Page() {
  return (
    <>
      <header className="page-head">
        <h1>Your route stays with you</h1>
        <p>RouteReel opens, draws and saves everything in this tab. There is no account, and no server that could receive a file.</p>
      </header>
      <div className="page-body policy">
        <section>
          <h2>What this browser keeps</h2>
          <div>
            <SavedWork />
            <dl className="facts-kept">
              <div>
                <dt>The last route in the editor</dt>
                <dd>It is kept complete, also the part that is hidden in the video, together with your settings and smaller copies of your photos. That is how the editor can open where you left it. If you worked in two tabs, both versions are kept, and the button above clears both. Nothing of it leaves this browser.</dd>
              </div>
              <div>
                <dt>Language and colours</dt>
                <dd>The language and the light or dark theme you chose. They go when you clear the data of this website in your browser.</dd>
              </div>
              <div>
                <dt>The pages of this website</dt>
                <dd>So that RouteReel opens without a connection.</dd>
              </div>
            </dl>
          </div>
        </section>
        <section>
          <h2>What is in a saved file</h2>
          <div>
            <p>Videos and posters show what you see in the editor and nothing more. The hidden start and finish are not in them, and neither is what your camera wrote into the photos: place, time and model.</p>
            <p>A route saved as GPX holds the place, height, time and heart rate of every visible point. Turn that over in your mind before you post it.</p>
          </div>
        </section>
        <section>
          <h2>What leaves this device</h2>
          <div>
            <p>Nothing, until you send it yourself. “Send to…” opens another Loadout app in a new tab and hands it the picture, without a detour through a server.</p>
          </div>
        </section>
        <section>
          <h2>What the web server sees</h2>
          <div>
            <p>Like every website, it sees your internet address and which page you load. It does not see what you do there. RouteReel counts no visitors and loads nothing from other addresses.</p>
            <DesignNote />
          </div>
        </section>
      </div>
    </>
  );
}
