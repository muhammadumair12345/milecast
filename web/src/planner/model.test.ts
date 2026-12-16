import { expect, it, vi, afterEach } from "vitest";
import { corridorTemperature, forecast, request, type Trip } from "./model";
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const cell = {
  center: [41, -80],
  bands: Array(49).fill(0),
  temperatures: Array(49).fill(null),
};
it("uses only the selected hour for the corridor range and keeps zero", () => {
  const grid = forecast.parse({
    size: 0.2,
    cells: [
      { ...cell, temperatures: [0, ...cell.temperatures.slice(1)] },
      { ...cell, temperatures: [-4, ...cell.temperatures.slice(1)] },
    ],
  });
  expect(corridorTemperature(grid, 0)).toBe("-4°F to 0°F");
  expect(corridorTemperature(grid, 48)).toBe("");
  expect(
    forecast.safeParse({ size: 0.2, cells: [{ ...cell, bands: [1] }] }).success,
  ).toBe(false);
});
it("isolates cargo and expires browser results", async () => {
  vi.useFakeTimers();
  const load = vi.fn(async () => Response.json({ size: 0.2, cells: [cell] }));
  vi.stubGlobal("fetch", load);
  const from = {
    label: "Detroit",
    zone: "America/Detroit",
    point: [42, -83],
  } as Trip["from"];
  const trip = {
    from,
    to: { ...from, point: [41, -82] },
    leave: "2026-12-16T12:00:00Z",
    spacing: 10,
    pounds: 40001,
  } satisfies Trip;
  const run = (pounds: number) =>
    request("compare?view=weather", forecast, new AbortController().signal, {
      ...trip,
      pounds,
    });
  await run(40001);
  await run(40001);
  expect(load).toHaveBeenCalledTimes(1);
  await run(40000);
  expect(load).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(61000);
  await run(40001);
  expect(load).toHaveBeenCalledTimes(3);
});
