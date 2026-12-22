import "./pages.css";

export const metadata = {
  title: { absolute: "Page not found · RouteReel" },
  robots: { index: false },
};
export default function NotFound() {
  return (
    <section className="astray">
      {/* A crossed-out blaze: this is not the way. */}
      <svg viewBox="0 0 120 200" aria-hidden="true">
        <rect x="3" y="3" width="114" height="194" fill="#fbfcf7" stroke="var(--ink)" strokeWidth="5" />
        <rect x="5.5" y="100" width="109" height="94.5" fill="#cc3b22" />
        <path d="M-2 40 122 160M122 40-2 160" stroke="var(--paper)" strokeWidth="34" />
        <path d="M-2 40 122 160M122 40-2 160" stroke="var(--ink)" strokeWidth="20" />
      </svg>
      <div>
        <h1>This path is not on the map</h1>
        <p>Where a blaze is crossed out, nobody should go on. Turn round and take one of these.</p>
        <div className="astray-doors">
          <a className="board" href="/">
            Back to the start
          </a>
          <a className="link" href="/editor/">
            Open the editor
          </a>
        </div>
      </div>
    </section>
  );
}
