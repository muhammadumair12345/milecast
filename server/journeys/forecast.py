from datetime import UTC, datetime
from math import ceil, floor, isfinite

from .network import Unavailable, fetch
from .policy import Reading


def grid(roads):
    """Cover the road plus a one-cell buffer on a bounded geographic grid."""
    size = 0.2
    while True:
        cells = set()
        for road in roads:
            for mile in road.samples(max(1, int(size * 28))):
                (lat, lon), _, _ = road.at(mile)
                row, col = floor(lat / size), floor(lon / size)
                cells.update((row + i, col + j) for i in (-1, 0, 1) for j in (-1, 0, 1))
        if len(cells) <= 96:
            break
        size *= 1.5
    return size, [
        (round((i + 0.5) * size, 4), round((j + 0.5) * size, 4)) for i, j in sorted(cells)
    ]


def weather(points, start, finish):
    def day(stamp):
        return datetime.fromtimestamp(stamp, UTC).date().isoformat()

    result = {}
    ordered_points = sorted(set(points))
    for offset in range(0, len(ordered_points), 40):
        group = ordered_points[offset : offset + 40]
        params = dict(
            latitude=",".join(str(p[0]) for p in group),
            longitude=",".join(str(p[1]) for p in group),
            temperature_unit="fahrenheit",
            hourly="temperature_2m,wind_speed_10m,rain,showers,snowfall",
            wind_speed_unit="mph",
            precipitation_unit="inch",
            timeformat="unixtime",
            start_date=day(start),
            end_date=day(finish + 3600),
        )
        data = fetch("https://api.open-meteo.com/v1/forecast", params, 900)
        rows = data if isinstance(data, list) else [data]
        if len(group) != len(rows):
            raise Unavailable("Forecast data is incomplete. Please retry.")
        for p, row in zip(group, rows, strict=True):
            result[p] = row["hourly"]
    return result


def temperature(hours, stamp):
    index = floor((stamp - hours["time"][0]) / 3600 + 0.5)
    temperatures = hours.get("temperature_2m") or []
    return temperatures[index] if 0 <= index < len(temperatures) else None


def reading(hours, stamp):
    # Wind is instantaneous. Precipitation describes the hour ending at its timestamp.
    offset = (stamp - hours["time"][0]) / 3600
    near = floor(offset + 0.5)
    end = ceil(offset)
    if offset < 0 or end >= len(hours["time"]):
        raise Unavailable("Choose an earlier departure within the forecast window.")
    if any(hours["time"][i] != hours["time"][0] + 3600 * i for i in (near, end)):
        raise Unavailable("Forecast timeline has missing hours.")
    wind = hours["wind_speed_10m"][near]
    rain, showers, snow = (hours[k][end] for k in ("rain", "showers", "snowfall"))
    if not all(
        isinstance(n, (int, float)) and isfinite(n) and n >= 0
        for n in (wind, rain, showers, snow)
    ):
        raise Unavailable("A forecast reading is missing. Try a different time.")
    return Reading(wind, round(rain + showers, 5), snow)
