import { describe, expect, it } from "vitest";
import { drawFrame, prepareFrame } from "./draw-frame";
import { projection } from "./geo";
import { standing } from "./race";
import { prepare, type Route } from "./route";
import { sampleMiddle, sampleTrack } from "./sample";
import { makeScene, startLook } from "./scene";
import type { Surface } from "./surface";
import { SvgSurface } from "./svg";
import { TrackBuilder } from "./track";
import { wordsFor } from "./words";

/** A straight way to the east through these points: metres and seconds. */
const way = (points: readonly (readonly [metres: number, seconds?: number])[]): Route => {
  const track = new TrackBuilder("Test");
  for (const [metres, seconds] of points) track.add(0, metres / 111_195, 100, seconds === undefined ? undefined : 1e9 + seconds);
  const built = track.build();
  const { route } = built ? prepare(built, projection({ lat: 0, lon: 0 })) : { route: null };
  if (!route) throw new Error("No route");
  return route;
};
const steady = (metres: number, seconds: number) => way(Array.from({ length: 101 }, (_, at) => [(at * metres) / 100, (at * seconds) / 100] as const));

describe("a race", () => {
  it("is won by the faster one, also when the device counted fewer metres", () => {
    // The second one was half a minute faster, but its way came out 70 metres shorter. The first used to win.
    const own = steady(10_020, 3600);
    const other = steady(9950, 3570);
    expect(standing(own, other, own.length)).toMatchObject({ ahead: 2 });
    expect(standing(own, other, own.length).seconds).toBeCloseTo(30, 0);
    expect(standing(own, other, own.length).metres).toBeCloseTo(other.length, 3);
    expect(standing(other, own, other.length)).toMatchObject({ ahead: 1 });
    expect(standing(other, own, other.length).seconds).toBeCloseTo(30, 0);
    // Halfway it is half of that.
    expect(standing(own, other, own.length / 2).seconds).toBeCloseTo(15, 0);
  });

  it("writes the gap beside the one who is behind, as every list of results does", () => {
    const [slow, fast] = [steady(5000, 1800), steady(5000, 1500)];
    const written = (own: Route, other: Route): string[] => {
      const scene = makeScene({ route: own, rival: { route: other, names: ["Ada", "Ben"] }, land: null, look: startLook, words: wordsFor("en", "km", "pace") });
      const texts: string[] = [];
      const surface = new SvgSurface(1920, 1080, { family: "x", measure: (text, size) => text.length * size * 0.5, title: "" });
      const spy = Object.assign(Object.create(Object.getPrototypeOf(surface)), surface, { text: (text: string) => void texts.push(text) }) as Surface;
      drawFrame(spy, { scene, tick: { metres: own.length, pause: null, close: 0, finish: 1, begin: 1 }, prepared: prepareFrame(spy, scene), paintLand: () => undefined });
      return texts.filter((text) => /^(Ada|Ben)/.test(text));
    };
    expect(written(slow, fast)).toEqual(["Ada  +5:00", "Ben"]);
    expect(written(fast, slow)).toEqual(["Ada", "Ben  +5:00"]);
    expect(written(fast, fast)).toEqual(["Ada", "Ben"]);
  });

  it("starts and ends side by side for two who are equally fast", () => {
    const own = steady(5000, 1500);
    for (const share of [0, 0.3, 0.8, 1]) expect(standing(own, steady(5040, 1500), own.length * share)).toMatchObject({ ahead: 0, seconds: 0 });
  });

  it("goes on while one of them naps", () => {
    // Fast to the hut at 3 km, half an hour of sleep, and on.
    const dog = way([[0, 0], [1500, 300], [3000, 600], [3000, 2400], [4500, 2700], [6000, 3000]]);
    const own = steady(6000, 2400);
    const at = (minutes: number) => standing(own, dog, (minutes * 60 * own.length) / 2400);
    // Asleep in front, and the other one still needs ten minutes to the hut.
    expect(at(10)).toMatchObject({ ahead: 2 });
    expect(at(10).seconds).toBeCloseTo(600, -1);
    expect(at(18).seconds).toBeCloseTo(120, -1);
    // Passed. The dog gets there when it has slept.
    expect(at(21)).toMatchObject({ ahead: 1 });
    expect(at(21).metres).toBeCloseTo(3000, 0);
    expect(at(21).seconds).toBeGreaterThan(1100);
    expect(at(40)).toMatchObject({ ahead: 1 });
    expect(at(40).seconds).toBeCloseTo(600, 0);
  });

  it("shows two planned routes side by side, because they have no times", () => {
    const plan = way([[0], [2000], [4000]]);
    const other = way([[0], [1000], [2000]]);
    expect(standing(plan, other, plan.length / 2)).toMatchObject({ ahead: 0, seconds: 0 });
    expect(standing(plan, other, plan.length / 2).metres).toBeCloseTo(1000, 0);
    expect(standing(plan, steady(2000, 600), plan.length).metres).toBeCloseTo(2000, 0);
  });

  it("against the shepherd's dog ends the way the two recordings say", () => {
    const flat = projection(sampleMiddle);
    const you = prepare(sampleTrack(), flat).route as Route;
    const dog = prepare(sampleTrack("dog"), flat).route as Route;
    const end = standing(you, dog, you.length);
    expect(end.ahead).toBe((dog.duration ?? 0) < (you.duration ?? 0) ? 2 : 1);
    expect(end.seconds).toBe(Math.abs(Math.round(dog.duration ?? 0) - Math.round(you.duration ?? 0)));
  });

  it("ends with the difference between the two times that are written down", () => {
    // 1736.4 and 2170.5 seconds are 28:56 and 36:11. From one to the other it is 7:15, though the recordings say 434.1 seconds.
    const [own, other] = [steady(2060, 1736.4), steady(2060, 2170.5)];
    const { time } = wordsFor("en", "km", "pace");
    expect([time(own.duration ?? 0), time(other.duration ?? 0)]).toEqual(["28:56", "36:11"]);
    expect(standing(own, other, own.length)).toMatchObject({ ahead: 1, seconds: 435 });
    expect(standing(other, own, other.length)).toMatchObject({ ahead: 2, seconds: 435 });
  });
});
