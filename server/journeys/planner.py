from dataclasses import asdict
from datetime import timedelta

from . import forecast, roads
from .network import Unavailable
from .policy import Score, explain


def display_path(line, marks):
    # Keep both vertices of each sampled edge, even for very long routes.
    if len(line) <= 30000:
        return line
    indices = {round(i * (len(line) - 1) / 29999) for i in range(30000)}
    for mark in marks:
        indices.update((mark["index"], min(mark["index"] + 1, len(line) - 1)))
    mapping = {index: i for i, index in enumerate(sorted(indices))}
    for mark in marks:
        mark["index"] = mapping[mark["index"]]
    return [line[index] for index in mapping]


def build(request):
    candidates = roads.options_for(
        request.origin, request.destination, request.pounds, request.leave
    )
    start = request.leave.timestamp()
    span = max(48 * 3600, max(r.seconds[-1] for r in candidates))
    if span > 7 * 86400:
        raise Unavailable("Trip exceeds the available forecast. Choose a shorter trip.")
    size, centers = forecast.grid(candidates)
    stops = [
        [(mile, *road.at(mile)) for mile in road.samples(request.spacing)]
        for road in candidates
    ]
    points = [p for route in stops for _, p, _, _ in route]
    hourly = forecast.weather(points, start, start + span)
    ranked = []
    for road, route in zip(candidates, stops, strict=True):
        marks = []
        for mile, point, seconds, index in route:
            values = forecast.reading(hourly[point], start + seconds)
            factors = values.factors(request.pounds)
            level = max(factors.values())
            marks.append(
                dict(
                    position=point,
                    index=index,
                    mile=round(mile, 1),
                    eta=(request.leave + timedelta(seconds=seconds)).isoformat(),
                    level=level,
                    temperature=forecast.temperature(hourly[point], start + seconds),
                    causes=[k for k, v in factors.items() if v == level and level],
                    **asdict(values),
                )
            )
        score = Score.measure(
            [s[0] for s in route], [s["level"] for s in marks], road.seconds[-1]
        )
        ranked.append(
            (
                score,
                dict(
                    path=display_path(road.line, marks),
                    marks=marks,
                    minutes=round(score.seconds / 60),
                    miles=round(road.miles[-1], 1),
                    average=round(score.mean, 3),
                    blocked=bool(score.miles[4]),
                    exposure=[round(v, 2) for v in score.miles],
                ),
            )
        )
    ranked.sort(key=lambda item: item[0].key)
    return dict(
        routes=[r for _, r in ranked],
        reason=explain([s for s, _ in ranked]),
        gridSize=size,
        centers=centers,
    )


def overlay(plan, request):
    start = request.leave.timestamp()
    centers = plan["centers"]
    forecasts = forecast.weather(centers, start, start + 48 * 3600)
    return [
        dict(
            center=p,
            temperatures=[
                forecast.temperature(forecasts[p], start + h * 3600) for h in range(49)
            ],
            bands=[
                forecast.reading(forecasts[p], start + h * 3600).level(request.pounds)
                for h in range(49)
            ],
        )
        for p in centers
    ]
