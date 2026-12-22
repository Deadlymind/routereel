"use client";
import { forgetWork } from "@/editor/entry";
import "./pages.css";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="page-head">
      <h1>We couldn’t display this workspace.</h1>
      <div>
        <p>Try again first. If it stops here every time, the saved work may be damaged. Without it, the editor opens with the sample.</p>
        <div className="astray-doors">
          <button className="board" type="button" onClick={reset}>
            Try again
          </button>
          <button
            className="link"
            type="button"
            onClick={() => {
              void forgetWork()
                .catch(() => undefined)
                .then(() => location.reload());
            }}
          >
            Clear saved work
          </button>
        </div>
      </div>
    </section>
  );
}
