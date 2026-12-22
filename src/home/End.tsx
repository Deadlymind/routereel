/** The last signpost: its boards are the ways on from here. */
export function End({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="end">
      <div className="end-words">
        <h2>Which way was yours?</h2>
        <p>Watches, bike computers and tracking apps all let you download a recorded tour. Any of these files will do: GPX, TCX, FIT, KML or GeoJSON.</p>
        <a className="link" href="/guide/#files">
          Where to find the file
        </a>
      </div>
      <div className="end-sign">
        <button type="button" className="board end-board" onClick={onOpen}>
          Open a GPS file
        </button>
        <a className="board end-board pale" href="/editor/">
          Try the sample first
        </a>
      </div>
    </section>
  );
}
