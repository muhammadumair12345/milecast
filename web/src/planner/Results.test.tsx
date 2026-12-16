import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { detailRouteIndex, Results } from "./Results";
import type { Result, Road, Stop } from "./model";

const origin: Stop = {
  index: 0,
  position: [41, -87],
  mile: 0,
  eta: "2026-12-16T15:00:00Z",
  temperature: 30,
  wind: 14,
  rain: 0,
  snow: 0,
  level: 0,
  causes: [],
};
const trip: Result["trip"] = {
  from: {
    label: "Chicago, Illinois",
    zone: "America/Chicago",
    point: origin.position,
  },
  to: { label: "Detroit, Michigan", zone: "America/Detroit", point: [42, -83] },
  leave: origin.eta,
  pounds: 42000,
  spacing: 25,
};
function route(minutes: number, blocked = false): Road {
  const end: Stop = {
    ...origin,
    position: trip.to.point,
    index: 1,
    mile: 25,
    eta: new Date(Date.parse(origin.eta) + minutes * 60000).toISOString(),
    wind: blocked ? 55 : 12,
    level: blocked ? 4 : 0,
    causes: blocked ? ["Wind"] : [],
  };
  return {
    miles: 25,
    minutes,
    blocked,
    average: blocked ? 4 : 0,
    exposure: blocked ? [0, 0, 0, 0, 25] : [25, 0, 0, 0, 0],
    path: [origin.position, end.position],
    marks: [origin, end],
  };
}
function render(routes: Road[], selected = 0) {
  const reason = routes[0].blocked
    ? "No route recommended."
    : "Lowest weather exposure.";
  return renderToStaticMarkup(
    <Results
      data={{ trip, report: { routes, reason } }}
      selected={selected}
      select={() => {}}
      edit={() => {}}
    />,
  ).replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
}
it.each([1, 2, 3])(
  "shows %i distinct options with a single recommendation",
  (n) => {
    const html = render(
      Array.from({ length: n }, (_, i) => route(30 + i)),
      n - 1,
    );
    expect(html.match(/aria-pressed=/g)).toHaveLength(n);
    expect(html.match(/Recommended/g)).toHaveLength(1);
    expect(html.includes("requested options")).toBe(n < 3);
    expect(html).toContain("Wed 9:30 AM CST");
    expect(html).toContain("25 mi");
  },
);
it("keeps the first recommendation when a different card is selected", () => {
  const html = render([route(35), route(30), route(20, true)], 1);
  expect(html.indexOf("Recommended")).toBeLessThan(
    html.indexOf('aria-pressed="true"'),
  );
  expect(html).toContain("Adds 5 min");
  expect(html).not.toContain("Adds 15 min");
});
it("shows the blocking explanation without a winning badge", () => {
  const html = render([route(30, true), route(35, true)]);
  expect(html).toContain('role="alert"');
  expect(html).toContain("No Travel");
  expect(html).not.toContain("Recommended");
  expect(html).not.toContain("Why this route?");
});
it("resolves a clicked checkpoint to its route even if selection updates", () => {
  const alternative = route(42);
  const checkpoint: Stop = {
    ...origin,
    index: 1,
    mile: 12.5,
    eta: "2026-12-16T15:20:00Z",
    position: [41.5, -85],
    level: 2,
    wind: 38,
    causes: ["Wind"],
  };
  alternative.marks.splice(1, 0, checkpoint);
  expect(detailRouteIndex([route(30), alternative], checkpoint, 0)).toBe(1);
});
