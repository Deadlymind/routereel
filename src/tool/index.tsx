"use client";
import { Route, RotateCcw, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { message } from "./media";
import {
  demo,
  dist,
  gain,
  palettes,
  largestSegment,
  parseSegments,
  project,
  render,
  type Settings,
} from "./route";
import { Studio, Formats, Slider, type Format } from "./Studio";
import "./studio.css";

const example = demo();
const defaults: Settings = {
  theme: "Lagoon",
  title: "The ridge loop",
  activity: "Trail run",
  unit: "km",
  stroke: 8,
  terrain: true,
  ahead: true,
  profile: true,
};
const initialTime = { time: 6.4 };
export default function RouteReel() {
  const file = useRef<HTMLInputElement>(null);
  const [segments, setSegments] = useState([example]);
  const [segment, setSegment] = useState(0);
  const points = segments[segment];
  const [name, setName] = useState("Sample · Ridge loop");
  const [look, setLook] = useState(defaults);
  const [format, setFormat] = useState<Format>("16:9");
  const [seconds, setSeconds] = useState(10);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [seek, setSeek] = useState(initialTime);
  const path = useMemo(() => project(points), [points]);
  const [reverse, setReverse] = useState(false);
  const track = useMemo(
    () => (reverse ? project(points.slice().reverse()) : path),
    [path, points, reverse],
  );
  function change(opts: Partial<Settings>) {
    setLook((current) => ({ ...current, ...opts }));
  }
  function reset() {
    setSegments([example]);
    setSegment(0);
    setName("Sample · Ridge loop");
    setLook(defaults);
    setFormat("16:9");
    setSeconds(10);
    setReverse(false);
    setError("");
    setSeek({ ...initialTime });
  }
  function selectSegment(index: number) {
    try {
      project(segments[index]);
      setSegment(index);
      setSeek({ time: seconds * 0.65 });
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }
  async function load(f?: File) {
    if (!f) return;
    setWaiting(true);
    setError("");
    try {
      if (f.size > 25 * 1024 * 1024)
        throw Error("Use a route file smaller than 25 MB.");
      const routes = parseSegments(await f.text());
      const selected = largestSegment(routes);
      project(routes[selected]);
      setSegments(routes);
      setSegment(selected);
      setName(f.name);
      setReverse(false);
      change({
        title: "My route",
        activity: "",
      });
      setSeek({ time: seconds * 0.65 });
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? "Invalid GeoJSON. Check your file and try again."
          : message(e),
      );
    } finally {
      setWaiting(false);
    }
  }
  return (
    <Studio
      slug="routereel"
      title="Route replay"
      subtitle="Bring a run, ride or hike to life with a moving trail and elevation profile."
      name="routereel"
      badge={points === example ? "Demo route" : "Track preview"}
      actions={
        <>
          <input
            type="file"
            ref={file}
            hidden
            accept=".gpx,.kml,.geojson,.json,.xml"
            onChange={(e) => {
              void load(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button type="button" className="cut-action" onClick={reset}>
            <RotateCcw size={15} />
            Sample trail
          </button>
          <button
            type="button"
            className="cut-action cut-save"
            onClick={() => file.current?.click()}
          >
            <Upload size={16} />
            Open GPS file
          </button>
        </>
      }
      duration={seconds}
      seek={seek}
      draw={(c, w, h, t) => render(c, w, h, track, t / seconds, look)}
      error={error}
      dismissError={() => setError("")}
      onFile={load}
      waiting={waiting}
      format={format}
      timeline={
        <div className="cut-group">
          <div className="cut-row">
            <Route size={20} />
            <strong style={{ overflowWrap: "anywhere" }}>{name}</strong>
          </div>
          {segments.length > 1 && (
            segments.length > 200 ? (
              <Slider
                label="Route segment"
                min={1}
                max={segments.length}
                value={segment + 1}
                unit={` / ${segments.length}`}
                onChange={(v) => selectSegment(v - 1)}
              />
            ) : (
              <label className="cut-label">
                Route segment
                <select
                  aria-label="Route segment"
                  className="cut-input"
                  value={segment}
                  onChange={(e) => selectSegment(+e.target.value)}
                >
                  {segments.map((line, i) => (
                    <option key={`${i}-${line.length}`} value={i}>
                      {i + 1} / {segments.length} · {line.length} points
                    </option>
                  ))}
                </select>
              </label>
            )
          )}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(115px,1fr))",
              gap: 14,
            }}
          >
            {[
              ["Distance", dist(path.total, look.unit) + " " + look.unit],
              ["Ascent", track.elevation ? gain(track.climb, look.unit) : "—"],
              [
                "High point",
                track.elevation ? gain(track.high, look.unit) : "—",
              ],
              ["Track points", String(track.count)],
            ].map(([label, value]) => (
              <div key={label}>
                <span className="cut-mono">{label}</span>
                <div
                  style={{
                    fontSize: 22,
                    fontWeight: 650,
                    letterSpacing: "-.04em",
                  }}
                >
                  {value}
                </div>
              </div>
            ))}
          </div>
          <p className="cut-small">
            GPX, KML or GeoJSON · Up to 25 MB. For multiple tracks we use the
            segment with the most points. The marker moves at a steady distance
            per second. Contour lines are decorative. Check for private
            locations before sharing.
          </p>
        </div>
      }
      controls={
        <>
          <section>
            <h2>Story</h2>
            <label className="cut-label">
              Title
              <input
                className="cut-input"
                value={look.title}
                maxLength={40}
                onChange={(e) => change({ title: e.target.value })}
              />
            </label>
            <div className="cut-pair">
              <label className="cut-label">
                Activity
                <input
                  maxLength={20}
                  className="cut-input"
                  value={look.activity}
                  onChange={(e) => change({ activity: e.target.value })}
                />
              </label>
              <label className="cut-label">
                Units
                <select
                  className="cut-input"
                  value={look.unit}
                  onChange={(e) =>
                    change({ unit: e.target.value as Settings["unit"] })
                  }
                >
                  <option value="km">km / m</option>
                  <option value="mi">mi / ft</option>
                </select>
              </label>
            </div>
            <label className="cut-check">
              <input
                type="checkbox"
                checked={reverse}
                onChange={(e) => setReverse(e.target.checked)}
              />
              Reverse direction
            </label>
          </section>
          <section>
            <h2>
              Trail style <span className="cut-mono">{look.theme}</span>
            </h2>
            <div className="cut-swatches">
              {(Object.keys(palettes) as Settings["theme"][]).map((theme) => (
                <button
                  type="button"
                  aria-pressed={look.theme === theme}
                  aria-label={theme}
                  title={theme}
                  key={theme}
                  onClick={() => change({ theme })}
                  style={{
                    background:
                      "linear-gradient(125deg," +
                      palettes[theme][0] +
                      " 53%," +
                      palettes[theme][1] +
                      " 54%)",
                  }}
                />
              ))}
            </div>
            <Slider
              label="Line weight"
              value={look.stroke}
              min={3}
              max={16}
              onChange={(stroke) => change({ stroke })}
            />
            <label className="cut-check">
              <input
                type="checkbox"
                checked={look.ahead}
                onChange={(e) => change({ ahead: e.target.checked })}
              />
              Show trail ahead
            </label>
            <label className="cut-check">
              <input
                type="checkbox"
                checked={look.terrain}
                onChange={(e) => change({ terrain: e.target.checked })}
              />
              Contour pattern
            </label>
            <label className="cut-check">
              <input
                type="checkbox"
                checked={look.profile && track.elevation}
                disabled={!track.elevation}
                onChange={(e) => change({ profile: e.target.checked })}
              />
              Elevation profile{!track.elevation ? " · No elevation data" : ""}
            </label>
          </section>
          <section>
            <h2>Video settings</h2>
            <Formats value={format} set={setFormat} />
            <Slider
              label="Duration"
              min={3}
              max={60}
              value={seconds}
              unit="s"
              onChange={(s) => {
                setSeconds(s);
                setSeek({ time: 0.65 * s });
              }}
            />
          </section>
        </>
      }
    />
  );
}
