from datetime import UTC, datetime, timedelta
from unittest.mock import Mock

import pytest

from journeys import forecast, network, roads
from journeys.policy import Reading
from journeys.roads import Road


def payload():
    return {
        "origin": [41, -87],
        "destination": [42, -83],
        "leave": (datetime.now(UTC) + timedelta(days=1))
        .replace(minute=0, second=0, microsecond=0)
        .isoformat(),
        "pounds": 45000,
        "spacing": 25,
    }


@pytest.mark.parametrize("field", ["origin", "destination", "leave", "pounds", "spacing"])
def test_required(client, field):
    data = payload()
    del data[field]
    assert client.post("/api/compare", data, content_type="application/json").status_code == 400


@pytest.mark.parametrize(
    "change",
    [
        {"pounds": 0},
        {"pounds": 45001},
        {"pounds": True},
        {"spacing": 20},
        {"origin": [42, -83]},
        {"leave": "2020-01-01T00:00:00Z"},
        {"leave": "2040-01-01T00:00:00Z"},
        {"leave": "2026-01-01T12:00:00"},
    ],
)
def test_invalid(client, change):
    assert (
        client.post(
            "/api/compare", payload() | change, content_type="application/json"
        ).status_code
        == 400
    )


def fake_weather(points, start, finish):
    return {
        p: {
            "time": [start + 3600 * h for h in range(50)],
            "temperature_2m": [i - 10 for i in range(50)],
            "wind_speed_10m": [10, 35, 45, 55] + [5] * 44 + [25, 10],
            "rain": [0] * 50,
            "showers": [0] * 50,
            "snowfall": [0] * 50,
        }
        for p in points
    }


@pytest.mark.parametrize("spacing", [10, 25, 50])
@pytest.mark.parametrize("distance", [7, 100, 107])
def test_plan_and_overlay(client, monkeypatch, spacing, distance):
    candidates = [
        Road([(41, -87), (41.5, -85), (42, -83)], [0, distance * 0.5, distance], [0, t / 2, t])
        for t in [7200, 1200, 900]
    ]
    provider = Mock(return_value=candidates)
    monkeypatch.setattr(roads, "options_for", provider)
    monkeypatch.setattr(forecast, "weather", fake_weather)
    data = payload() | {"spacing": spacing}

    def run(suffix=""):
        response = client.post("/api/compare" + suffix, data, content_type="application/json")
        assert response.status_code == 200
        return response.json()

    result = run()
    assert run() == result
    assert [r["minutes"] for r in result["routes"]] == [15, 20, 120]
    assert result["routes"][-1]["blocked"]
    assert "Shortest" in result["reason"]
    for row in result["routes"]:
        assert [s["mile"] for s in row["marks"]] == [*range(0, distance, spacing), distance]
        for mark in row["marks"]:
            dt = datetime.fromisoformat(mark["eta"]) - datetime.fromisoformat(data["leave"])
            assert dt.total_seconds() == pytest.approx(
                row["minutes"] * 60 * mark["mile"] / distance
            )
    grid = run("?view=weather")
    assert 0 < len(grid["cells"]) <= 96
    for cell in grid["cells"]:
        assert cell["temperatures"] == list(range(-10, 39))
        assert cell["bands"] == [0, 3, 4, 4] + [0] * 44 + [1]
    provider.assert_called_once()


def tomtom_trip(points, miles, seconds):
    return {
        "legs": [{"points": [dict(latitude=y, longitude=x) for y, x in points]}],
        "progress": [
            dict(pointIndex=i, distanceInMeters=m * 1609.344, travelTimeInSeconds=t)
            for i, m, t in zip([0, len(points) - 1], [0, miles], [0, seconds], strict=True)
        ],
    }


def test_arrival_uses_sparse_progress():
    trip = tomtom_trip([(40, -80), (41, -80), (42, -80), (43, -80)], 50, 4000)
    trip["progress"].insert(
        1, dict(pointIndex=1, distanceInMeters=25 * 1609.344, travelTimeInSeconds=3000)
    )
    road = Road.parse(trip)
    assert road.at(25)[1] == pytest.approx(3000)
    assert road.at(37.5)[1] == pytest.approx(3500)


def test_wind_and_hourly_accumulation():
    data = fake_weather([0], 0, 7200)[0]
    data["rain"][1] = 0.15
    data["showers"][1] = 0.1
    assert forecast.reading(data, 600) == Reading(10, 0.25, 0)
    assert forecast.reading(data, 3600) == Reading(35, 0.25, 0)
    data["wind_speed_10m"][1] = None
    with pytest.raises(network.Unavailable):
        forecast.reading(data, 3600)


def test_road_failure(client, monkeypatch):
    monkeypatch.setattr(roads, "query", Mock(side_effect=network.Unavailable("Offline")))
    assert (
        client.post("/api/compare", payload(), content_type="application/json").status_code
        == 503
    )


def test_city_search(client, monkeypatch):
    mock = Mock(
        return_value={
            "results": [
                dict(
                    name="Dallas",
                    admin1="Texas",
                    feature_code="PPLA2",
                    latitude=32.7,
                    longitude=-96.8,
                    timezone="America/Chicago",
                )
            ]
        }
    )
    monkeypatch.setattr("journeys.api.fetch", mock)
    assert client.get("/api/cities?q=a").status_code == 400
    assert client.get("/api/cities?q=Dallas").json()["cities"][0]["label"] == "Dallas, Texas"


def test_provider_cache(client, monkeypatch):
    result = Mock(status_code=200)
    result.json.return_value = {"cities": []}
    request = Mock(return_value=result)
    monkeypatch.setattr(network._client, "get", request)
    for _ in range(2):
        client.get("/api/cities?q=chicago")
    request.assert_called_once()


def test_alternate_preferences_remove_near_duplicates(monkeypatch):
    def path(offset):
        return Road([(41, -83), (41 + offset, -82), (41, -81)], [0, 55, 110], [0, 3600, 7200])

    main, nearby, north, south = map(path, [0, 0.001, 0.2, -0.2])
    provider = Mock(
        side_effect=[
            {"routes": [main, nearby]},
            {"routes": [north, main, south]},
        ]
    )
    monkeypatch.setattr(roads, "query", provider)
    monkeypatch.setattr(Road, "parse", staticmethod(lambda trip: trip))
    assert roads.options_for(main.line[0], main.line[-1], 42000, datetime.now(UTC)) == [
        main,
        north,
        south,
    ]
    first, second = [c.args[1] for c in provider.call_args_list]
    assert first["travelMode"] == second["travelMode"] == "truck"
    assert second["avoid"] == "tollRoads"
    assert first["vehicleWeight"] == second["vehicleWeight"] == 34927


@pytest.mark.parametrize("offline", [True, False])
def test_unique_route_preserved_if_no_alternatives(monkeypatch, offline):
    main = Road([(41, -83), (41, -81)], [0, 110], [0, 7200])
    response = {"routes": [main]}
    fallback = [network.Unavailable("Offline")] if offline else [response] * 4
    provider = Mock(side_effect=[response, *fallback])
    monkeypatch.setattr(roads, "query", provider)
    monkeypatch.setattr(Road, "parse", staticmethod(lambda trip: trip))
    assert roads.options_for(main.line[0], main.line[-1], 1000, datetime.now(UTC)) == [main]
    assert provider.call_count == (2 if offline else 3)


def test_fahrenheit_batching_and_order(monkeypatch):
    params = []

    def fetch(url, query, ttl):
        params.append(query)
        rows = [
            {"hourly": {"temperature_2m": [float(lat)], "time": [0]}}
            for lat in query["latitude"].split(",")
        ]
        return rows[0] if len(rows) == 1 else rows

    monkeypatch.setattr(forecast, "fetch", fetch)
    points = [(40 + i / 100, -80) for i in range(41)]
    result = forecast.weather([*reversed(points), points[0]], 0, 3600)
    assert len(params) == 2
    assert all(
        p["temperature_unit"] == "fahrenheit" and "temperature_2m" in p["hourly"]
        for p in params
    )
    assert all(forecast.temperature(result[p], 0) == p[0] for p in points)


def test_missing_weather_is_not_low_risk():
    hours = fake_weather([0], 0, 3600)[0]
    hours["temperature_2m"][1] = None
    assert forecast.temperature(hours, 1800) is None
    assert forecast.reading(hours, 1800).level(42000) == 3
    hours["time"][1] += 3600
    with pytest.raises(network.Unavailable):
        forecast.reading(hours, 1800)


def test_vertex_budget_keeps_checkpoint_edges():
    from journeys.planner import display_path

    line = [(41, i) for i in range(70000)]
    marks = [{"index": i} for i in [0, 12345, 69999]]
    reduced = display_path(line, marks)
    assert len(reduced) <= 30006
    assert reduced[marks[1]["index"] : marks[1]["index"] + 2] == line[12345:12347]
    assert reduced[-1] == line[-1]


def test_concurrent_miss_and_independent_keys(client):
    from concurrent.futures import ThreadPoolExecutor

    from journeys.caching import cached

    load = Mock(return_value={"risk": 3})
    with ThreadPoolExecutor(max_workers=8) as pool:
        assert (
            list(pool.map(lambda _: cached("same", 10, load), range(16))) == [{"risk": 3}] * 16
        )
    load.assert_called_once()
    assert cached("other", 10, lambda: {"risk": 0}) == {"risk": 0}


def test_shared_cache_outage(client, monkeypatch):
    from redis.exceptions import ConnectionError

    from journeys import caching

    remote = Mock()
    remote.get.side_effect = ConnectionError()
    monkeypatch.setattr(caching, "caches", {"shared": remote})
    monkeypatch.setattr(caching, "settings", Mock(CACHES={"shared": {}}))
    load = Mock(return_value="fallback")
    for _ in range(2):
        assert caching.cached("trip", 30, load) == "fallback"
    load.assert_called_once()


def test_route_cache(monkeypatch):
    monkeypatch.setenv("TOMTOM_API_KEY", "dummy")
    response = Mock(status_code=200)
    response.json.return_value = {"routes": []}
    request = Mock(return_value=response)
    monkeypatch.setattr(network._client, "get", request)
    for weight in (10000, 10000, 12000):
        roads.query(roads.ENDPOINT, {"vehicleWeight": weight})
    assert request.call_count == 2


@pytest.mark.parametrize("wind,expected", [(35, "severe"), (45, "blocked")])
def test_weather_over_speed_and_all_blocked(client, monkeypatch, wind, expected):
    roads_by_time = [
        Road([(41, -87), (lat, -85), (42, -83)], [0, 25, 50], [0, t / 2, t])
        for lat, t in [(41.1, 1800), (41.5, 3600), (41.9, 5400)]
    ]
    monkeypatch.setattr(roads, "options_for", Mock(return_value=roads_by_time))

    def weather(points, start, finish):
        data = fake_weather(points, start, finish)
        for point, hours in data.items():
            risky = point == (41.1, -85) or expected == "blocked"
            hours["wind_speed_10m"] = [wind if risky else 10] * 50
        return data

    monkeypatch.setattr(forecast, "weather", weather)
    result = client.post("/api/compare", payload(), content_type="application/json").json()
    rows = result["routes"]
    if expected == "blocked":
        assert all(r["blocked"] and r["exposure"][4] == 50 for r in rows)
        assert "No route recommended" in result["reason"]
    else:
        assert [r["minutes"] for r in rows] == [60, 90, 30]
        assert rows[-1]["exposure"][3] == 50
        assert rows[-1]["marks"][1]["causes"] == ["Wind and cargo"]
        assert rows[0]["average"] == 0


def test_only_json_requests(client):
    assert client.post("/api/compare", "{}", content_type="text/plain").status_code == 415


@pytest.mark.parametrize(
    "status,message", [(401, "denied"), (403, "denied"), (429, "limit"), (400, "process")]
)
def test_tomtom_failures(monkeypatch, status, message):
    monkeypatch.setenv("TOMTOM_API_KEY", "dummy")
    response = Mock(status_code=status)
    response.json.return_value = {}
    monkeypatch.setattr(network._client, "get", Mock(return_value=response))
    with pytest.raises(network.Unavailable, match=message):
        roads.query(roads.ENDPOINT, {})


def test_missing_token(monkeypatch):
    monkeypatch.delenv("TOMTOM_API_KEY", raising=False)
    with pytest.raises(network.Unavailable, match="not configured"):
        roads.query(roads.ENDPOINT, {})


@pytest.mark.parametrize("progress", [[], [{}], [{"pointIndex": 1}], None])
def test_invalid_progress(progress):
    with pytest.raises(network.Unavailable):
        Road.parse(tomtom_trip([(41, -88), (40, -112)], 1420, 72000) | {"progress": progress})


@pytest.mark.parametrize(
    "start,end,distance",
    [((41.85, -87.65), (40.76, -111.89), 1420), ((42.33, -83.05), (41.5, -81.69), 170)],
)
def test_tomtom_comparison(client, monkeypatch, start, end, distance):
    monkeypatch.setenv("TOMTOM_API_KEY", "local-dummy")
    monkeypatch.setattr(forecast, "weather", fake_weather)
    request = payload() | dict(origin=start, destination=end, pounds=42000)
    response = Mock(status_code=200)
    response.json.return_value = {
        "routes": [
            tomtom_trip(
                [start, (sum([start[0], end[0]]) / 2 + offset, (start[1] + end[1]) / 2), end],
                distance + i * 10,
                distance * 60 + i * 600,
            )
            for i, offset in enumerate([0, 0.4, -0.4])
        ]
    }
    get = Mock(return_value=response)
    monkeypatch.setattr(network._client, "get", get)

    def run(suffix):
        r = client.post("/api/compare" + suffix, request, content_type="application/json")
        assert r.status_code == 200
        assert b"local-dummy" not in r.content
        return r.json()

    routes = run("")["routes"]
    assert len(routes) == 3
    assert sorted(r["miles"] for r in routes) == [distance, distance + 10, distance + 20]
    for route in routes:
        assert route["marks"][-1]["mile"] == route["miles"]
        assert route["marks"][1]["mile"] == 25
    assert len(run("?view=weather")["cells"][0]["bands"]) == 49
    get.assert_called_once()
    params = get.call_args.kwargs["params"]
    assert params["departAt"] == request["leave"].replace("+00:00", "Z")
    assert params["vehicleWeight"] == 34927
    assert params["maxAlternatives"] == 2
    assert params["extendedRouteRepresentation"] == ["distance", "travelTime"]
    assert params["key"] == "local-dummy"


@pytest.mark.parametrize("spacing", [10, 25, 50])
def test_weather_window_at_shared_crossing(client, monkeypatch, spacing):
    """A short wind event clears before the second truck reaches the crossing."""
    crossing = (41.5, -85)
    options = [
        Road([(41, -87), crossing, (42, -83)], [0, 50, 100], [0, t, 2 * t])
        for t in (3600, 7200, 10800)
    ]
    monkeypatch.setattr(roads, "options_for", Mock(return_value=options))

    def weather(points, start, finish):
        data = fake_weather(points, start, finish)
        for point, hours in data.items():
            hours["wind_speed_10m"] = [10] * 50
            if point == crossing:
                hours["wind_speed_10m"][1] = 40
        return data

    monkeypatch.setattr(forecast, "weather", weather)
    response = client.post(
        "/api/compare", payload() | {"spacing": spacing}, content_type="application/json"
    )
    rows = response.json()["routes"]
    assert [r["minutes"] for r in rows] == [240, 360, 120]
    assert [r["marks"][50 // spacing]["level"] for r in rows] == [0, 0, 3]
    assert rows[-1]["exposure"][3] == 2 * spacing
