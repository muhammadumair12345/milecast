import "@fontsource-variable/manrope";
import { lazy, Suspense, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Alert,
  Button,
  CssBaseline,
  LinearProgress,
  ThemeProvider,
} from "@mui/material";
import { CircleHelp, CloudSun } from "lucide-react";
import { theme, Guide } from "./ui/kit";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { tripForm, type TripFields } from "./planner/tripForm";
import { Editor } from "./planner/Editor";
import { Results, Detail } from "./planner/Results";
import {
  type Trip,
  type Result,
  type Stop,
  type Grid,
  comparison,
  forecast,
  request,
} from "./planner/model";
import "./style.css";
const Atlas = lazy(() => import("./atlas/Map"));
function App() {
  const form = useForm<TripFields, unknown, Trip>({
    resolver: zodResolver(tripForm),
    mode: "onTouched",
    defaultValues: {
      from: null,
      to: null,
      departure: "",
      offset: 0,
      pounds: "",
      spacing: 25,
    },
  });
  const [from, to] = useWatch({ control: form.control, name: ["from", "to"] });
  const [result, show] = useState<Result | null>(null),
    [grid, paint] = useState<Grid | null>(null);
  const [selected, select] = useState(0),
    [stop, inspect] = useState<Stop | null>(null);
  const [guide, help] = useState(false),
    [loading, wait] = useState(false),
    [error, fail] = useState(""),
    [warning, warn] = useState("");
  const places = useMemo(() => [from, to], [from, to]);
  const controller = useRef<AbortController | null>(null);
  function edit() {
    controller.current?.abort();
    show(null);
    paint(null);
    inspect(null);
    select(0);
    wait(false);
    warn("");
  }
  async function submit(trip: Trip) {
    edit();
    fail("");
    wait(true);
    const active = new AbortController();
    controller.current = active;
    const { signal } = active;
    try {
      const report = await request("compare", comparison, signal, trip);
      if (signal.aborted) return;
      show({ trip, report });
      wait(false);
      try {
        const overlay = await request(
          "compare?view=weather",
          forecast,
          signal,
          trip,
        );
        if (!signal.aborted) paint(overlay);
      } catch {
        if (!signal.aborted)
          warn("Heatmap unavailable. Edit the trip and try again.");
      }
    } catch (e) {
      if (!signal.aborted) {
        wait(false);
        fail(e instanceof Error ? e.message : "Trip unavailable.");
      }
    }
  }
  return (
    <>
      <header>
        <div className="inline">
          <img src="/mark.svg" alt="" width="38" />
          <b>Milecast</b>
          <span className="product">Truck route planner</span>
        </div>
        <Button onClick={() => help(true)} startIcon={<CircleHelp size={17} />}>
          How risk works
        </Button>
      </header>
      <main>
        <aside>
          <div className="body">
            <div hidden={!!result}>
              <fieldset disabled={loading}>
                <Editor
                  clearError={() => fail("")}
                  {...{ form, loading, submit }}
                />
              </fieldset>
            </div>
            {loading && (
              <div className="loading-state" role="status">
                <LinearProgress />
                <p>Finding truck routes and checking forecasts…</p>
                <Button onClick={edit}>Cancel</Button>
              </div>
            )}
            {error && <Alert severity="error">{error}</Alert>}
            {result && (
              <Results data={result} {...{ selected, select, edit }} />
            )}
          </div>
          <footer>
            <CloudSun size={18} aria-hidden="true" />
            <span>
              Weather by{" "}
              <a
                href="https://open-meteo.com/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Open-Meteo
              </a>
              {" · "}
              Places by{" "}
              <a
                href="https://www.geonames.org/"
                target="_blank"
                rel="noopener noreferrer"
              >
                GeoNames
              </a>
              {" · "}
              Routes by{" "}
              <a
                href="https://www.tomtom.com/"
                target="_blank"
                rel="noopener noreferrer"
              >
                TomTom
              </a>
            </span>
          </footer>
        </aside>
        <Suspense fallback={<LinearProgress />}>
          <Atlas
            data={result}
            {...{ places, selected, select, inspect, grid, warning }}
          />
        </Suspense>
      </main>
      {stop && result && (
        <Detail
          stop={stop}
          inspect={inspect}
          data={result}
          selected={selected}
          close={() => inspect(null)}
        />
      )}
      {guide && <Guide close={() => help(false)} />}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <ThemeProvider theme={theme}>
    <CssBaseline />
    <App />
  </ThemeProvider>,
);
