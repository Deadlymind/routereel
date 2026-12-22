import { End } from "./End";
import { Films } from "./Films";
import { Hero } from "./Hero";
import { Hidden } from "./Hidden";
import { Measures } from "./Measures";
import { Wall } from "./Wall";
import "./home.css";

export function Home() {
  return (
    <>
      <Hero />
      <Films />
      <Hidden />
      <Measures />
      <Wall />
      <End />
    </>
  );
}
