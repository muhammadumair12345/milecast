import { expect, it } from "vitest";
import { sections, trace, advance } from "./geometry";
import { comparison, localTimes, time, type Road } from "../planner/model";

const road: Road = {
  minutes: 120,
  average: 2,
  miles: 100,
  blocked: false,
  exposure: [0, 0, 100, 0, 0],
  path: [
    [40, -80],
    [41, -80],
    [41, -79],
  ],
  marks: [
    {
      position: [40, -80],
      mile: 0,
      index: 0,
      level: 2,
      temperature: 32,
      wind: 37,
      rain: 0,
      snow: 0,
      causes: ["Wind"],
      eta: "2026-12-15T14:00:00Z",
    },
    {
      position: [41, -80],
      mile: 50,
      index: 1,
      level: 0,
      temperature: 32,
      wind: 1,
      rain: 0,
      snow: 0,
      causes: [],
      eta: "2026-12-15T15:30:00Z",
    },
    {
      position: [41, -79],
      mile: 100,
      index: 2,
      level: 3,
      temperature: 32,
      wind: 45,
      rain: 0,
      snow: 0,
      causes: ["Wind"],
      eta: "2026-12-15T16:00:00Z",
    },
  ],
};
it.each([
  [0, 40, -80],
  [0.75, 40.5, -80],
  [1.5, 41, -80],
  [1.75, 41, -79.5],
  [2, 41, -79],
  [48, 41, -79],
])("places the truck at hour %d", (h, lat, lon) => {
  expect(trace(road)(h)).toEqual([lat, lon]);
});
it("colors each segment by the worse endpoint", () => {
  expect(sections(road).map((x) => x.level)).toEqual([2, 3]);
});
it("rejects a missing route or missing checkpoints", () => {
  expect(comparison.safeParse({ reason: "", routes: [] }).success).toBe(false);
  expect(
    comparison.safeParse({ reason: "", routes: [{ ...road, marks: [] }] })
      .success,
  ).toBe(false);
});
it("preserves origin time across a zone boundary", () => {
  expect(time(road.marks[0].eta, "America/Chicago")).toBe("Tue 8:00 AM CST");
});
it("rejects a skipped wall time", () =>
  expect(localTimes("2026-03-08T02:30", "America/Chicago")).toEqual([]));
it("offers both fall-back offsets", () =>
  expect(localTimes("2026-11-01T01:30", "America/Chicago")).toHaveLength(2));

it("keeps playback aligned with elapsed time and stops at hour 48", () => {
  expect(advance(2, 1500)).toBe(3.5);
  expect(advance(47.9, 200)).toBe(48);
  expect(advance(48, 500)).toBe(48);
  expect(advance(0, -1)).toBe(0);
});
