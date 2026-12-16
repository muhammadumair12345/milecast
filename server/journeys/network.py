"""HTTP access to routing, search and forecast providers."""

import os
from hashlib import sha256
from urllib.parse import urlencode

import httpx

from .caching import cached


class Unavailable(Exception):
    pass


class NoRoad(Unavailable):
    """No usable path for this pair of points."""


_client = httpx.Client(
    timeout=25, headers={"User-Agent": "Milecast/1.0 (truck weather assessment)"}
)


def fetch(url, params, ttl, *, routing=False):
    service = "TomTom" if routing else ("City search" if "geocoding" in url else "Weather")
    token = os.getenv("TOMTOM_API_KEY", "").strip() if routing else ""
    if routing and not token:
        raise Unavailable("Truck routing is not configured. Set TOMTOM_API_KEY on the server.")
    key = sha256((url + urlencode(sorted(params.items()), doseq=True)).encode()).hexdigest()

    def load():
        try:
            result = _client.get(url, params=params | {"key": token} if routing else params)
            if routing and result.status_code in (401, 403):
                raise Unavailable("TomTom denied routing access. Check the server API key.")
            if routing and result.status_code == 400:
                if result.json().get("detailedError", {}).get("code") == "NO_ROUTE_FOUND":
                    raise NoRoad("No truck route was found. Try a nearby city.")
                raise Unavailable(
                    "TomTom could not process this trip. Check the locations and departure time."
                )
            if result.status_code == 429:
                raise Unavailable(
                    f"{service} request limit reached. Please try again in a minute."
                )
            result.raise_for_status()
            data = result.json()
        except (httpx.HTTPError, ValueError):
            raise Unavailable(f"{service} is temporarily unavailable. Please retry.") from None
        if not isinstance(data, (dict, list)):
            raise Unavailable("Invalid provider response.")
        return data

    return cached(key, ttl, load, provider=True)
