import { describe, expect, it } from "vitest";
import { sampleTrack } from "@/engine/sample";
import type { TrackFile } from "@/engine/track";
import { pixelsFor } from "./film-size";
import { limits, newProject, ratioOf, sampleProject, shapes, shortName, switched, tooFar } from "./project";

const file: TrackFile = { tracks: [sampleTrack(), sampleTrack("dog")], stops: [] };

describe("a name in a race", () => {
  it("is cut between two words when a file brings a whole sentence", () => {
    expect(shortName(" Ada ")).toBe("Ada");
    expect(shortName("Round the lake in the rain")).toBe("Round the lake in the…");
    expect(shortName("Donaudampfschifffahrtsgesellschaft")).toBe("Donaudampfschifffahrtsg…");
    expect(shortName("x".repeat(24))).toHaveLength(24);
  });
});

describe("a new project", () => {
  it("always hides the start and the finish, whatever the last one did", () => {
    const before = { ...sampleProject(), hide: false };
    const next = newProject(file, "tour", before);
    expect(next.hide).toBe(true);
    expect(next.radius).toBe(200);
    expect(newProject(file, "tour", { ...before, radius: 600 }).radius).toBe(600);
  });

  it("keeps how the picture looks, but nothing that belongs to the last route", () => {
    const before = { ...sampleProject(), title: "Old", you: "Ada", water: 300, look: { ...sampleProject().look, sheet: "Glacier" as const, turn: 1 } };
    const next = newProject(file, "tour", before);
    expect(next.look.sheet).toBe("Glacier");
    expect(next.look.turn).toBe(0);
    expect(next.title).toBeNull();
    expect(next.you).toBeNull();
    expect(next.water).toBeNull();
    expect(next.pictures).toHaveLength(0);
    expect(next.rival).toBeNull();
  });

  it("gives the same file the same land", () => {
    expect(newProject(file, "a").seed).toBe(newProject(file, "b").seed);
  });

  it("does not make the land from the front door, which the hills would then give away", () => {
    /** Up a mountain and back, from one door or from another. */
    const tour = (door: number, summit: number): TrackFile => {
      const lat = Float64Array.from({ length: 101 }, (_, at) => 47 + summit * Math.sin((at / 100) * Math.PI));
      const lon = Float64Array.from({ length: 101 }, (_, at) => (at % 100 ? 8 : door));
      return { tracks: [{ name: "", lat, lon, ele: null, time: null, heart: null, pieces: [0] }], stops: [] };
    };
    const { seed } = newProject(tour(8, 0.05), "a");
    expect(newProject(tour(8.0005, 0.05), "a").seed).toBe(seed);
    expect(newProject(tour(8, 0.051), "a").seed).not.toBe(seed);
  });
});

it("drops the photos when another track is chosen, because they belong to the points of the first", () => {
  const project = sampleProject();
  expect(project.pictures).toHaveLength(3);
  expect(switched({ ...project, file }, 1, null).pictures).toHaveLength(0);
  expect(switched({ ...project, file }, project.track, project.piece).pictures).toHaveLength(3);
});

it("drops the lake and a rival from elsewhere when another track is chosen", () => {
  const [here, dog] = file.tracks;
  const abroad = { ...here, lat: here.lat.map((lat) => lat - 20) };
  const project = { ...sampleProject(), file: { tracks: [here, dog, abroad], stops: [] }, water: 1500, rival: { track: dog, name: null, sample: true } };
  expect(switched(project, 1, null).rival).toBe(project.rival);
  expect(switched(project, 1, null).water).toBeNull();
  expect(switched(project, 2, null).rival).toBeNull();
  expect(switched(project, 0, null).water).toBe(1500);
});

it("only lets tracks race that are in the same part of the world", () => {
  expect(tooFar(sampleTrack(), sampleTrack("dog"))).toBeNull();
  const track = sampleTrack();
  expect(tooFar(track, { ...track, lat: track.lat.map((lat) => lat - 20) })).toBeGreaterThan(1_000_000);
});

it("gives every shape and size an even number of pixels", () => {
  for (const shape of Object.keys(shapes) as (keyof typeof shapes)[]) {
    for (const size of ["720p", "1080p", "1440p", "4K"] as const) {
      const { width, height } = pixelsFor(size, ratioOf({ as: "film", shape, paper: "portrait" }));
      expect(width % 2).toBe(0);
      expect(height % 2).toBe(0);
      expect(width / height).toBeCloseTo(shapes[shape][0] / shapes[shape][1], 2);
    }
  }
  expect(pixelsFor("1080p", 16 / 9)).toEqual({ width: 1920, height: 1080 });
  expect(pixelsFor("1080p", 9 / 16)).toEqual({ width: 1080, height: 1920 });
  expect(limits.seconds).toEqual([3, 60]);
});
