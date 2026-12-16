import { Button } from "@mui/material";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Wind,
  Thermometer,
  CloudRain,
  Snowflake,
} from "lucide-react";
import { Metric, OptionCard, Status } from "../ui/kit";
import {
  type Result,
  type Road,
  type Stop,
  colors,
  time,
  duration,
  fahrenheit,
} from "./model";
import { Risk, Sheet } from "../ui/kit";
type Props = {
  data: Result;
  selected: number;
  select: (i: number) => void;

  edit: () => void;
};
export function detailRouteIndex(routes: Road[], stop: Stop, selected: number) {
  const match = routes.findIndex((route) => route.marks.includes(stop));
  return match < 0 ? selected : match;
}
export function Results({ data, selected, select, edit }: Props) {
  const {
    trip,
    report: { routes, reason },
  } = data;
  const fastest = Math.min(
    ...routes.filter((r) => !r.blocked).map((r) => r.minutes),
  );
  const extra = routes[0].minutes - fastest;
  return (
    <div className="results">
      <Button onClick={edit} startIcon={<ArrowLeft size={16} />}>
        Edit trip
      </Button>
      <h1>
        {trip.from.label.split(",")[0]} → {trip.to.label.split(",")[0]}
      </h1>
      <p>
        {time(trip.leave, trip.from.zone)} ·{" "}
        {trip.pounds.toLocaleString("en-US")} lb · Every {trip.spacing} mi
      </p>
      {routes.length < 3 && (
        <p>Found {routes.length} of 3 requested options.</p>
      )}
      {routes[0].blocked && <p role="alert">{reason}</p>}
      {routes.map((r, i) => (
        <OptionCard key={i} active={selected === i} choose={() => select(i)}>
          <span className="row">
            <b>Route {i + 1}</b>
            {r.blocked || i === 0 ? (
              <Status blocked={r.blocked} />
            ) : (
              <small>
                {r.minutes === routes[0].minutes
                  ? "Same drive time"
                  : duration(Math.abs(r.minutes - routes[0].minutes)) +
                    (r.minutes > routes[0].minutes ? " longer" : " faster")}
              </small>
            )}
          </span>
          <span className="metrics">
            <Metric label="Drive">{duration(r.minutes)}</Metric>
            <Metric label="Distance">
              {r.miles.toLocaleString("en-US")} mi
            </Metric>
            <Metric label="Arrival">
              {time(r.marks[r.marks.length - 1].eta, trip.from.zone)}
            </Metric>
          </span>
          <span className="meter" aria-hidden>
            {r.exposure.map((value, k) =>
              value > 0 ? (
                <i key={k} style={{ flex: value, background: colors[k] }} />
              ) : null,
            )}
          </span>
          <span className="exposure">
            {r.exposure.map((v, k) =>
              v > 0 ? (
                <span key={k}>
                  <Risk level={k} /> {v < 0.05 ? "<0.1" : Number(v.toFixed(1))}{" "}
                  mi
                </span>
              ) : null,
            )}
            <span>Avg. risk {r.average} / 4</span>
          </span>
          {i === 0 && !r.blocked && (
            <span className="reason">
              <b>Why this route? </b>
              {reason}
              {extra > 0
                ? " Adds " +
                  duration(extra) +
                  " over the fastest eligible route."
                : ""}
            </span>
          )}
        </OptionCard>
      ))}
    </div>
  );
}
export function Detail({
  stop,
  close,
  data,
  selected,
  inspect,
}: {
  stop: Stop;
  close: () => void;
  data: Result;
  selected: number;
  inspect: (stop: Stop) => void;
}) {
  const { trip, report } = data;
  const routeIndex = detailRouteIndex(report.routes, stop, selected);
  const marks = report.routes[routeIndex].marks;
  const index = marks.indexOf(stop);
  if (index < 0) return null;
  const last = index === marks.length - 1;
  const place =
    index === 0
      ? trip.from.label
      : last
        ? trip.to.label
        : "Mile " + stop.mile.toLocaleString("en-US");
  const readings = [
    [Thermometer, "Temperature", fahrenheit(stop.temperature)],
    [Wind, "Sustained wind", stop.wind + " mph"],
    [CloudRain, "Rain", stop.rain + " in/hr"],
    [Snowflake, "Snow", stop.snow + " in/hr"],
  ] as const;
  return (
    <Sheet
      title={
        "Route " +
        (routeIndex + 1) +
        " · " +
        (index === 0 ? "Departure" : last ? "Arrival" : "Checkpoint")
      }
      close={close}
    >
      <section className="checkpoint" aria-live="polite">
        <div className="row">
          <strong>{place}</strong>
          <span
            className="rating"
            style={{ backgroundColor: colors[stop.level] + "18" }}
          >
            <Risk level={stop.level} />
          </span>
        </div>
        <div className="stop-time">
          {index === 0 ? "Leaves" : "ETA"} {time(stop.eta, trip.from.zone)} ·{" "}
          {trip.pounds.toLocaleString("en-US")} lb
        </div>
        <div className="readings">
          {readings.map(([Icon, name, value]) => (
            <Metric label={name} key={name}>
              <Icon size={17} aria-hidden />
              {value}
            </Metric>
          ))}
        </div>
        <p>
          {stop.causes.length
            ? (stop.level === 4 ? "No travel due to " : "Risk driven by ") +
              stop.causes.join(", ").toLowerCase() +
              "."
            : "Wind, rain and snow are all below the risk thresholds."}
        </p>
      </section>
      <div className="row stop-nav">
        <Button
          size="small"
          disabled={index <= 0}
          onClick={() => inspect(marks[index - 1])}
          startIcon={<ChevronLeft size={16} />}
        >
          Previous
        </Button>
        <span>
          {index + 1} of {marks.length}
        </span>
        <Button
          size="small"
          disabled={last}
          onClick={() => inspect(marks[index + 1])}
          endIcon={<ChevronRight size={16} />}
        >
          Next
        </Button>
      </div>
    </Sheet>
  );
}
