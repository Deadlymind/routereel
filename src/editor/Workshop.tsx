"use client";
import { useAwake } from "@/ui/awake";
import { Editor, Unfolding } from "./Editor";
import "./editor.css";

/** The editor needs a browser: a canvas, storage, the language of the visitor. Until then its place is kept free. */
export function Workshop() {
  const here = useAwake();
  if (here) return <Editor />;
  return (
    <div className="editor">
      <h1 className="away">Editor</h1>
      <Unfolding />
      <div className="bar" />
      <div className="work" />
      <div className="side" />
    </div>
  );
}
