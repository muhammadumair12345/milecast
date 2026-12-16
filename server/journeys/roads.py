from bisect import bisect_right
from dataclasses import dataclass
from datetime import UTC, datetime
from itertools import pairwise
from math import ceil, cos, hypot, radians

from .network import NoRoad, Unavailable, fetch

Point = tuple[float, float]
ENDPOINT = "https://api.tomtom.com/routing/1/calculateRoute"


def span(a, b):
    return hypot(a[0] - b[0], (a[1] - b[1]) * cos(radians((a[0] + b[0]) / 2)))


@dataclass
class Road:
    line: list[Point]
    miles: list[float]
    seconds: list[float]

    @classmethod
    def parse(cls, trip):
        """Interpolate sparse TomTom progress points along the road geometry."""
        try:
            line = [
                (float(p["latitude"]), float(p["longitude"])) for p in trip["legs"][0]["points"]
            ]
            progress = trip["progress"]
            if (
                len(line) < 2
                or progress[0]["pointIndex"] != 0
                or progress[-1]["pointIndex"] != len(line) - 1
                or any(not (-90 <= y <= 90 and -180 <= x <= 180) for y, x in line)
            ):
                raise ValueError
            miles, seconds = [0.0], [0.0]
            for a, b in pairwise(progress):
                i, j = a["pointIndex"], b["pointIndex"]
                distance = b["distanceInMeters"] / 1609.344
                elapsed = b["travelTimeInSeconds"]
                if not (
                    0 <= i < j < len(line)
                    and miles[-1] <= distance < float("inf")
                    and seconds[-1] <= elapsed < float("inf")
                ):
                    raise ValueError
                lengths = [span(u, v) for u, v in pairwise(line[i : j + 1])]
                total = sum(lengths)
                start, clock = miles[-1], seconds[-1]
                walked = 0
                for k, length in enumerate(lengths[:-1], 1):
                    walked += length
                    fraction = walked / total if total else k / (j - i)
                    miles.append(start + (distance - start) * fraction)
                    seconds.append(clock + (elapsed - clock) * fraction)
                miles.append(distance)
                seconds.append(elapsed)
            if miles[-1] <= 0 or seconds[-1] <= 0:
                raise ValueError
            return cls(line, miles, seconds)
        except (IndexError, KeyError, TypeError, ValueError, OverflowError):
            raise Unavailable("TomTom returned incomplete route data.") from None

    def at(self, mile):
        if mile >= self.miles[-1]:
            return self.line[-1], self.seconds[-1], len(self.line) - 1
        j = bisect_right(self.miles, mile)
        f = (mile - self.miles[j - 1]) / (self.miles[j] - self.miles[j - 1])

        def mix(x, y):
            return x + (y - x) * f

        return (
            (
                mix(self.line[j - 1][0], self.line[j][0]),
                mix(self.line[j - 1][1], self.line[j][1]),
            ),
            mix(self.seconds[j - 1], self.seconds[j]),
            j - 1,
        )

    def samples(self, spacing):
        return [*range(0, ceil(self.miles[-1]), spacing), self.miles[-1]]

    def footprint(self, scale):
        # Sample at roughly half a mile. Neighbouring bins tolerate minor road offsets.
        n = max(40, ceil(self.miles[-1] * 2))

        return {
            (round(y / scale), round(x / scale))
            for i in range(1, n)
            for y, x in [self.at(self.miles[-1] * i / n)[0]]
        }


def distinct(found, road):
    scale = min(0.01, (found[0] if found else road).miles[-1] / 3000)
    points = road.footprint(scale)
    for other in found:
        corridor = {
            (y + i, x + j)
            for y, x in other.footprint(scale)
            for i in (-1, 0, 1)
            for j in (-1, 0, 1)
        }
        if len(points - corridor) < 0.08 * len(points):
            return False
    return True


def query(url, params):
    return fetch(url, params, 300, routing=True)


def options_for(start: Point, end: Point, load: int, leave: datetime):
    locations = ":".join(f"{y:.6f},{x:.6f}" for y, x in (start, end))
    url = f"{ENDPOINT}/{locations}/json"
    params = dict(
        travelMode="truck",
        vehicleCommercial="true",
        vehicleWeight=round((35000 + load) * 0.45359237),
        departAt=leave.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        if leave > datetime.now(UTC)
        else "now",
        traffic="true",
        routeType="fastest",
        maxAlternatives=2,
        routeRepresentation="polyline",
        extendedRouteRepresentation=["distance", "travelTime"],
    )
    found = []
    for preference in ({}, {"avoid": "tollRoads"}, {"routeType": "eco"}):
        try:
            response = query(url, params | preference)
            if not isinstance(response, dict) or not isinstance(response.get("routes"), list):
                raise Unavailable("TomTom returned invalid route data.")
            for trip in response["routes"]:
                road = Road.parse(trip)
                if not found or distinct(found, road):
                    found.append(road)
                if len(found) == 3:
                    return found
        except Unavailable:
            if found:
                break
            raise
    if not found:
        raise NoRoad("No truck route was found. Try a nearby city.")
    return found
