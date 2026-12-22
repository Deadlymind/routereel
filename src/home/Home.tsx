"use client";
import { useFileDoor } from "./door";
import { End } from "./End";
import { Films } from "./Films";
import { Hero } from "./Hero";
import { Hidden } from "./Hidden";
import { Measures } from "./Measures";
import { Wall } from "./Wall";
import "./home.css";

export function Home() {
  // One door for the whole page, wherever its handles are and wherever a file is dropped.
  const { pick, field } = useFileDoor();
  return (
    <>
      {field}
      <Hero onOpen={pick} />
      <Films />
      <Hidden />
      <Measures />
      <Wall />
      <End onOpen={pick} />
    </>
  );
}
