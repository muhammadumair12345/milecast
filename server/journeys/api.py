from datetime import UTC, datetime, timedelta
from hashlib import sha256
from typing import Annotated, Literal

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST
from pydantic import AwareDatetime, BaseModel, Field, ValidationError

from . import planner
from .caching import cached
from .network import Unavailable, fetch

Coordinate = tuple[
    Annotated[float, Field(ge=24, le=50)], Annotated[float, Field(ge=-125, le=-66)]
]


class Journey(BaseModel):
    origin: Coordinate
    destination: Coordinate
    leave: AwareDatetime
    pounds: Annotated[int, Field(strict=True, ge=1, le=45000)]
    spacing: Literal[10, 25, 50]


def error(message, status=400):
    return JsonResponse({"message": message}, status=status)


@require_GET
def cities(request):
    term = " ".join(request.GET.get("q", "").split()).casefold()
    if not 2 <= len(term) <= 80:
        return error("Enter a US city name.")
    try:
        data = fetch(
            "https://geocoding-api.open-meteo.com/v1/search",
            dict(name=term.split(",")[0], countryCode="US", count=20),
            86400,
        )
        if not isinstance(data, dict):
            raise Unavailable("Invalid city data.")
        places = []
        for p in data.get("results", []):
            lat, lon = p["latitude"], p["longitude"]
            if not p.get("feature_code", "").startswith("PPL") or not (
                24 <= lat <= 50 and -125 <= lon <= -66
            ):
                continue
            label = p["name"] + ", " + p.get("admin1", "US")
            if label not in [city["label"] for city in places]:
                places.append(dict(label=label, point=[lat, lon], zone=p["timezone"]))
        return JsonResponse({"cities": places[:8]})
    except (Unavailable, KeyError, TypeError):
        return error("City search is unavailable. Try again shortly.", 503)


# Stateless read-only calculation. No cookies or session credentials are used.
@csrf_exempt
@require_POST
def compare(request):
    if request.content_type != "application/json":
        return error("Send a JSON trip.", 415)
    try:
        journey = Journey.model_validate_json(request.body)
    except ValidationError:
        return error("Check the cities, departure, cargo (1–45,000 lb) and interval.")
    now = datetime.now(UTC)
    if not now - timedelta(minutes=1) <= journey.leave <= now + timedelta(days=7):
        return error("Choose a departure within the next seven days.")
    if journey.origin == journey.destination:
        return error("Select two different cities.")
    journey.leave = journey.leave.astimezone(UTC)
    key = sha256(journey.model_dump_json().encode()).hexdigest()
    try:
        plan = cached("trip:" + key, 300, lambda: planner.build(journey))
        if request.GET.get("view") == "weather":
            grid_key = sha256(
                repr(
                    (plan["centers"], plan["gridSize"], journey.leave, journey.pounds)
                ).encode()
            ).hexdigest()
            cells = cached("grid:" + grid_key, 300, lambda: planner.overlay(plan, journey))
            return JsonResponse(dict(size=plan["gridSize"], cells=cells))
        return JsonResponse(
            dict(routes=plan["routes"], reason=plan["reason"]),
            json_dumps_params={"separators": (",", ":")},
        )
    except Unavailable as exc:
        return error(str(exc), 503)
    except (ValueError, TypeError, KeyError, IndexError, StopIteration):
        return error(
            "The provider returned incomplete trip data. Please try another trip.", 502
        )
