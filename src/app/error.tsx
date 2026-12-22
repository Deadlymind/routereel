"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section>
      <h1>We couldn’t display this workspace.</h1>
      <p>Try again, or reopen it with a smaller file.</p>
      <button className="board" type="button" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
