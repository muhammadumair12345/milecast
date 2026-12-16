import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState, useMemo } from "react";
import { LocateFixed, Plus, Minus, Layers, Pause, Play } from "lucide-react";

import { Slider, Switch, Tooltip } from "@mui/material";
import { DateTime } from "luxon";
import {
  type City,
  type Grid,
  type Result,
  type Stop,
  colors,
  fahrenheit,
  corridorTemperature,
  levels,
  time,
  duration,
} from "../planner/model";
import { sections, trace, advance } from "./geometry";
import { Risk, Tool } from "../ui/kit";
type Props = {
  places: (City | null)[];
  data: Result | null;
  grid: Grid | null;
  selected: number;
  select: (i: number) => void;
  inspect: (m: Stop) => void;
  warning: string;
};
function icon(html: string, w: number, h: number, lift = 0) {
  return L.divIcon({
    className: "pin",
    html,
    iconSize: [w, h],
    iconAnchor: [w / 2, h / 2 + lift],
  });
}
function label(text: string) {
  const el = document.createElement("span");
  el.textContent = text;
  return el;
}
function fit(map: L.Map, bounds: L.LatLngBounds, active: boolean) {
  if (!bounds.isValid()) return;
  const small = map.getSize().x < 610;
  map.fitBounds(bounds, {
    animate: false,
    paddingTopLeft: [small ? 53 : 100, 90],
    paddingBottomRight: [small ? 53 : 100, active ? 245 : 95],
    maxZoom: 10,
  });
}
export default function Atlas({
  places,
  data,
  selected,
  select,
  inspect,
  grid,
  warning,
}: Props) {
  const node = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [map, setMap] = useState<L.Map | null>(null);
  const [hour, seek] = useState(0),
    [playing, play] = useState(false),
    [visible, toggle] = useState(true);
  const truck = useRef<L.Marker | null>(null);
  const road = data?.report.routes[selected];
  const position = useMemo(() => (road ? trace(road) : null), [road]);
  const bounds = useMemo(
    () =>
      L.latLngBounds(
        data
          ? data.report.routes.flatMap((r) => r.path)
          : places.flatMap((c) => (c ? [c.point] : [])),
      ),
    [data, places],
  );
  useEffect(() => {
    const m = L.map(node.current!, {
      zoomControl: false,
      preferCanvas: true,
      zoomSnap: 0.25,
      minZoom: 3,
      maxZoom: 17,
      attributionControl: true,
    }).setView([40, -96], 5);
    m.attributionControl.setPrefix(false);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
    }).addTo(m);
    m.createPane("weather").style.cssText +=
      ";z-index:350;pointer-events:none;";
    const observer = new ResizeObserver(() => {
      m.invalidateSize();
      setWidth(m.getSize().x);
    });
    observer.observe(node.current!);
    setMap(m);
    return () => {
      observer.disconnect();
      m.remove();
    };
  }, []);
  useEffect(() => {
    if (map) fit(map, bounds, !!data);
  }, [map, bounds, data, width]);
  useEffect(() => {
    if (!map) return;
    const g = L.layerGroup().addTo(map);
    if (!data) {
      const points = places.flatMap((c) => (c ? [c.point] : []));
      if (points.length === 2)
        L.polyline(points, {
          color: "#6045c9",
          dashArray: "5 10",
          weight: 3,
          interactive: false,
        }).addTo(g);
      places.forEach((c, i) => {
        if (c)
          L.marker(c.point, {
            icon: icon(
              '<b class="endpoint">' + (i ? "B" : "A") + "</b>",
              32,
              32,
            ),
          })
            .bindTooltip(label(c.label.split(",")[0]), {
              permanent: true,
              direction: "top",
              offset: [0, -16],
            })
            .addTo(g);
      });
    } else {
      const { report, trip } = data;
      const draw = (idx: number) => {
        const r = report.routes[idx],
          on = idx === selected;
        const choose = () => select(idx);
        L.polyline(r.path, {
          color: on ? "#292344" : "#77718c",
          weight: on ? 10 : 6,
          opacity: on ? 0.85 : 0.68,
        })
          .bindTooltip("Route " + (idx + 1) + " · " + duration(r.minutes))
          .on("click", choose)
          .addTo(g);
        if (on)
          for (const part of sections(r))
            L.polyline(part.line, {
              color: colors[part.level],
              weight: 6,
              interactive: false,
            }).addTo(g);
        r.marks.forEach((p, j) => {
          const end = j === 0 || j === r.marks.length - 1;
          if (!on && end) return;
          const text =
            "Route " +
            (idx + 1) +
            " · " +
            p.mile +
            " mi · " +
            levels[p.level] +
            " · " +
            time(p.eta, trip.from.zone) +
            " · " +
            fahrenheit(p.temperature);
          const mark = on
            ? L.marker(p.position, {
                icon: icon(
                  '<span class="check-dot" style="background:' +
                    colors[p.level] +
                    '"></span>',
                  22,
                  22,
                ),
                title: undefined,
                alt: text,
                zIndexOffset: 350,
              })
            : L.circleMarker(p.position, {
                radius: 3.5,
                color: "white",
                weight: 1.5,
                fillColor: colors[p.level],
                fillOpacity: 0.85,
              });
          mark
            .on("click", (event: L.LeafletMouseEvent) => {
              play(false);
              choose();
              // Wide marker hit areas overlap on long trips. Keep keyboard focus exact.
              const click = event.originalEvent;
              if (!on || !click?.detail) {
                inspect(p);
                return;
              }
              const cursor = map.mouseEventToLayerPoint(click);
              const distance = (mark: typeof p) =>
                cursor.distanceTo(map.latLngToLayerPoint(mark.position));
              inspect(
                r.marks.reduce((nearest, candidate) =>
                  distance(candidate) < distance(nearest) ? candidate : nearest,
                p),
              );
            })
            .bindTooltip(label(text))
            .addTo(g);
          if (on && mark instanceof L.Marker)
            mark.getElement()?.setAttribute("aria-label", text);
          if (on && end)
            mark
              .unbindTooltip()
              .bindTooltip(
                label(
                  (map.getSize().x < 610
                    ? j
                      ? "B"
                      : "A"
                    : (j ? trip.to : trip.from).label.split(",")[0]) +
                    " · " +
                    (map.getSize().x < 610
                      ? DateTime.fromISO(p.eta)
                          .setZone(trip.from.zone)
                          .toFormat("h:mm a")
                      : time(p.eta, trip.from.zone)),
                ),
                { permanent: true, direction: "top", offset: [0, -17] },
              );
        });
        const p = trace(r)((r.minutes / 60) * (0.28 + idx * 0.22));
        const short = map.getSize().x < 610;
        const size = short ? 26 : 90;
        L.marker(p, {
          zIndexOffset: on ? 900 : 200,
          icon: icon(
            '<span class="roadtag ' +
              (on ? "chosen" : "") +
              '">' +
              (idx + 1) +
              (short ? "" : " · " + duration(r.minutes)) +
              "</span>",
            size,
            26,
            idx === 1 ? -26 : 26,
          ),
          title: "Route " + (idx + 1) + " · " + r.miles + " mi",
        })
          .on("click", choose)
          .addTo(g);
      };
      report.routes.forEach((_, i) => {
        if (i !== selected) draw(i);
      });
      draw(selected);
    }
    return () => {
      g.remove();
    };
  }, [map, places, data, selected, select, inspect, width]);
  const frame = Math.floor(hour);
  const cells = useMemo(() => {
    if (!grid) return [];
    const d = grid.size / 2;
    return grid.cells.map(({ center: [y, x], bands }) => ({
      bands,
      shape: L.rectangle(
        [
          [y - d, x - d],
          [y + d, x + d],
        ],
        { pane: "weather", interactive: false, stroke: false },
      ),
    }));
  }, [grid]);
  const peaks = useMemo(
    () =>
      !cells.length
        ? []
        : Array.from({ length: 49 }, (_, h) =>
            Math.max(...cells.map((c) => c.bands[h])),
          ),
    [cells],
  );
  useEffect(() => {
    if (!map || !visible) return;
    const group = L.layerGroup(cells.map((c) => c.shape)).addTo(map);
    return () => {
      group.remove();
    };
  }, [map, cells, visible]);
  useEffect(() => {
    if (!visible) return;
    for (const { shape, bands } of cells) {
      const v = bands[frame];
      shape.setStyle({
        fillColor: colors[v],
        fillOpacity: [0.12, 0.31, 0.43, 0.52, 0.64][v],
      });
    }
  }, [cells, visible, frame]);
  useEffect(() => {
    if (!map || !position) return;
    const marker = L.marker(position(0), {
      icon: icon(
        '<span class="truck-pin"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 17H2V5h12v12H8m6-9h4l4 5v4h-1m-5 0h-2"/><circle cx="5.5" cy="17.5" r="2.4"/><circle cx="18.5" cy="17.5" r="2.4"/></svg></span>',
        30,
        30,
      ),
      interactive: false,
      keyboard: false,
      zIndexOffset: 1100,
    }).addTo(map);
    truck.current = marker;
    return () => {
      marker.remove();
      truck.current = null;
    };
  }, [map, position]);
  useEffect(() => {
    if (position) truck.current?.setLatLng(position(hour));
  }, [hour, position, map]);
  useEffect(() => {
    if (!playing) return;
    let prev = performance.now(),
      id = 0;
    const step = (now: number) => {
      if (now - prev >= 32) {
        const elapsed = now - prev;
        prev = now;
        seek((h) => advance(h, elapsed));
      }
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [playing]);
  useEffect(() => {
    if (hour >= 48) play(false);
  }, [hour]);
  function jump(h: number) {
    play(false);
    seek(h);
  }
  useEffect(() => {
    seek(0);
    play(false);
    toggle(true);
  }, [data]);
  const departure = useMemo(
    () =>
      data
        ? DateTime.fromISO(data.trip.leave).setZone(data.trip.from.zone)
        : null,
    [data],
  );
  const stamps = useMemo(
    () =>
      Array.from(
        { length: 49 },
        (_, h) =>
          departure?.plus({ hours: h }).toFormat("ccc, h:mm a ZZZZ") ?? "",
      ),
    [departure],
  );
  const strip = useMemo(
    () =>
      peaks.map((v, h) => {
        const hint = "+" + h + "h · " + stamps[h] + " · " + levels[v];
        return (
          <Tooltip key={h} title={hint} arrow enterDelay={0} disableInteractive>
            <button
              aria-label={hint}
              aria-current={frame === h ? "time" : undefined}
              onClick={() => jump(h)}
            >
              <span style={{ background: colors[v], height: 7 + v * 3 }} />
            </button>
          </Tooltip>
        );
      }),
    [frame, peaks, stamps],
  );
  const stamp = stamps[frame];
  const range = useMemo(() => corridorTemperature(grid, frame), [grid, frame]);
  return (
    <section className="atlas" aria-label="Route map">
      <div className="leaf" ref={node} />
      <div className="tools">
        <Tool label="Zoom in" act={() => map?.zoomIn()}>
          <Plus />
        </Tool>
        <Tool label="Zoom out" act={() => map?.zoomOut()}>
          <Minus />
        </Tool>
        <Tool
          label="Fit trip"
          act={() => {
            if (map) fit(map, bounds, !!data);
          }}
        >
          <LocateFixed />
        </Tool>
      </div>
      {data ? (
        <>
          <label className="layer">
            <Layers size={17} />
            Heatmap
            <Switch
              size="small"
              disabled={!grid}
              checked={visible && !!grid}
              onChange={(e) => toggle(e.target.checked)}
            />
          </label>
          <div className="playback">
            <div className="row">
              <div className="inline">
                <Tool
                  label={playing ? "Pause" : hour >= 48 ? "Replay" : "Play"}
                  act={() => {
                    if (hour >= 48) seek(0);
                    play(!playing);
                  }}
                >
                  {playing ? <Pause /> : <Play />}
                </Tool>
                <b>{stamp}</b>
              </div>
              <strong>+{frame} h</strong>
            </div>
            <div className="timeline-note">
              {hour * 60 >= (road?.minutes ?? Infinity)
                ? "Truck arrived · "
                : ""}
              {grid ? "Peak corridor risk by hour" : "Hours from departure"}
              {range && <span className="temperature">{range}</span>}
            </div>
            {grid && (
              <div className="strip" aria-label="Highest corridor risk by hour">
                {strip}
              </div>
            )}
            <Slider
              aria-label="Hours from departure"
              min={0}
              max={48}
              step={1}
              valueLabelDisplay="auto"
              valueLabelFormat={(n) =>
                "+" + Math.floor(n) + "h · " + stamps[Math.floor(n)]
              }
              getAriaValueText={(n) => stamps[Math.floor(n)]}
              onPointerDown={() => play(false)}
              value={hour}
              onChange={(_, n) => {
                if (typeof n === "number") jump(n);
              }}
            />
            <div className="row fine">
              {[0, 12, 24, 36, 48].map((n) => (
                <button key={n} onClick={() => jump(n)}>
                  {n ? "+" + n + "h" : "Start"}
                </button>
              ))}
            </div>
            {!grid ? (
              <small role="status">
                {warning || "Loading corridor weather…"}
              </small>
            ) : (
              <div className="legend">
                {levels.map((l, i) => (
                  <Risk key={l} level={i} />
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="preview">City preview · Roads appear after search</div>
      )}
    </section>
  );
}
