"use client";
import { useAwake } from "@/ui/awake";
import { Editor } from "./Editor";
import "./editor.css";

/** The editor needs a browser: a canvas, storage, the language of the visitor. Until then its place is kept free. */
export function Workshop() {
  const here = useAwake();
  if (here) return <Editor />;
  return (
    <div className="editor waiting">
      <h1 className="away">Editor</h1>
      <div className="bar" />
      <div className="work">
        <p className="stage-wait">Unfolding the map…</p>
      </div>
      <div className="side" />
    </div>
  );
}
