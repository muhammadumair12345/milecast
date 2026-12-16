import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { tripForm, type TripFields } from "./tripForm";
const fields: TripFields = {
  from: { label: "Chicago", zone: "America/Chicago", point: [41.85, -87.65] },
  to: {
    label: "Salt Lake City",
    zone: "America/Denver",
    point: [40.76, -111.89],
  },
  departure: "2026-12-16T10:00",
  offset: 0,
  spacing: 25,
  pounds: "42000",
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-16T15:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});
it("reports all missing fields together", () => {
  const result = tripForm.safeParse({
    ...fields,
    from: null,
    to: null,
    pounds: "",
    departure: "",
  });
  expect(result.error?.issues.map((i) => i.path[0]).sort()).toEqual([
    "departure",
    "from",
    "pounds",
    "to",
  ]);
});
it.each([
  ["0", "at least"],
  ["45001", "exceed"],
  ["1.5", "whole number"],
  ["-1", "whole number"],
  ["", "Enter the cargo"],
])("validates weight %s", (pounds, msg) => {
  expect(
    tripForm.safeParse({ ...fields, pounds }).error?.issues[0].message,
  ).toContain(msg);
});
it.each(["1", "45000"])(
  "accepts boundary %s and converts Chicago time to UTC",
  (pounds) => {
    expect(tripForm.parse({ ...fields, pounds })).toMatchObject({
      leave: "2026-12-16T16:00:00.000Z",
      pounds: Number(pounds),
    });
  },
);
it.each(["invalid", "2026-12-16T08:59", "2026-12-23T09:01"])(
  "rejects departure %s",
  (departure) => {
    expect(
      tripForm.safeParse({ ...fields, departure }).error?.issues[0].path,
    ).toEqual(["departure"]);
  },
);
it("compares coordinates even when city names differ", () => {
  expect(
    tripForm.safeParse({
      ...fields,
      to: { ...fields.from!, label: "Chicago, Illinois" },
    }).error?.issues[0].path,
  ).toEqual(["to"]);
});
