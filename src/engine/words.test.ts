import { describe, expect, it } from "vitest";
import { wordsFor } from "./words";

describe("numbers and units", () => {
  it("writes lengths, heights and paces in both systems", () => {
    const metric = wordsFor("en", "km", "pace");
    expect(metric.join(metric.distance(12_345))).toBe("12.35 km");
    expect(metric.join(metric.height(1964.4))).toBe("1,964 m");
    // Ten kilometres an hour.
    expect(metric.tempoOf(10 / 3.6).value).toBe("6:00");
    const imperial = wordsFor("en", "mi", "speed");
    expect(imperial.join(imperial.distance(1609.344, 1))).toBe("1.0 mi");
    expect(imperial.join(imperial.height(1000))).toBe("3,281 ft");
    expect(imperial.tempoOf(4.4704).value).toBe("10.0");
  });

  it("follows the language", () => {
    const german = wordsFor("de", "km", "pace");
    expect(german.distance(12_345).value).toBe("12,35");
    expect(german.number(1239)).toBe("1.239");
  });

  it("writes times, with hours only when there are some", () => {
    const { time } = wordsFor("en", "km", "pace");
    expect(time(9)).toBe("0:09");
    expect(time(309)).toBe("5:09");
    expect(time(3909)).toBe("1:05:09");
    expect(time(-4)).toBe("0:00");
  });

  it("has no pace for somebody who stands still, and no minus zero", () => {
    const words = wordsFor("en", "km", "pace");
    expect(words.tempoOf(0).value).toBe("–");
    expect(words.number(-0.2)).toBe("0");
    expect(words.percent(-0.001)).toBe("0%");
  });
});
