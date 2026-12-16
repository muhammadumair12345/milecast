# Milecast

A weather-aware trip planner for trucks in the contiguous United States. Milecast compares up to three truck routes using the forecast for each checkpoint’s estimated arrival time. The map also shows how conditions around those roads change over the next 48 hours.

The React and TypeScript client uses Material UI, Leaflet and Luxon. Django handles truck routing, forecasts and route ranking. The demo needs an internet connection for city search, roads, maps and weather. Truck routing requires a [TomTom Routing API](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route) key. No database is required.

## Configure routing

Copy `.env.example` to `.env` in the project root. Set `TOMTOM_API_KEY` to your routing key and `DJANGO_SECRET_KEY` to a random value generated with `openssl rand -hex 32`. Keep the file private. The automated tests use synthetic responses and need no credentials.

## Run with Docker

From the project root, run `docker compose up --build`.

Open [Milecast](http://localhost:8080). Stop with `docker compose down`. The container builds the UI and serves it alongside Django through Gunicorn and WhiteNoise. Set ALLOWED_HOSTS to the intended domain when hosting externally.

## Develop locally

Use Python 3.15, uv and Node 26. Start each terminal at the repository root. The steps below use a macOS or Linux shell. For local development, Django reads environment variables from the shell. Compose reads the root `.env` file.

Start the API in the first terminal.

```sh
set -a
. ./.env
set +a
cd server
uv venv --python 3.15
uv pip install -r dev.txt
.venv/bin/python manage.py runserver 127.0.0.1:8127
```

Start the UI in a second terminal.

```sh
cd web
npm ci
npm run dev -- --port 5197
```

Open [the dev server](http://127.0.0.1:5197). The development secret is for local use only.

## Try it

1. Choose Detroit, Michigan and Cleveland, Ohio from the city suggestions. Click Departure to open the Material UI calendar and time picker. Times are shown in the origin’s time zone. Departures can be scheduled up to seven days ahead.
2. Set cargo between 1 and 45,000 lb and check the forecast every 10, 25 or 50 miles. The truck model adds 35,000 lb for the empty vehicle.
3. Compare routes. The first eligible option carries the recommendation. Select a card or numbered map marker to highlight a route. Use the map dots to inspect the weather.
4. Play the forecast or pick an hour on the colored strip. Hover or focus a bar for the local time and risk. Moving the slider pauses playback. The strip shows the highest risk in the corridor at each hour. Road segments keep their arrival-time ratings. The truck remains at the destination after arrival.

## How a route is scored

| Rating | Wind (mph) | Rain (in/hr) | Snow (in/hr) |
|---|---|---|---|
| Low · 0 | Below 25 | Below 0.10 | Below 0.5 |
| Moderate · 1 | 25 to under 35 | 0.10 to under 0.25 | 0.5 to under 1 |
| High · 2 | 35 to under 45 | 0.25 to under 0.50 | 1 to under 2 |
| Severe · 3 | 45 to under 55 | 0.50 through 1 | 2 through 3 |
| No Travel · 4 | 55 or higher | Above 1 | Above 3 |

Cargo over 40,000 lb raises wind of 35 to under 45 mph to Severe. Cargo over 30,000 lb raises wind of 45 to under 55 mph to No Travel. At 55 mph or higher, every load receives No Travel. The empty truck weight only affects the routing request.

The average is the sum of each segment’s miles multiplied by its rating, divided by total miles. For example, 75 Low miles and 25 Moderate miles give an average of 0.25 out of 4. Hover over a checkpoint or open its details to see the local conditions. The heatmap follows the selected hour, while route colors follow arrival times.

## Where to find the code

| Location | Responsibility |
|---|---|
| `web/src/planner/` | Trip form, validation, API response schemas, comparisons and checkpoint details |
| `web/src/atlas/` | Map layers, playback and truck position |
| `web/src/ui/` | Shared Material UI components and theme |
| `server/dispatch/` | Django settings, URL routing and server configuration |
| `server/journeys/` | API, truck routes, forecasts, scoring and caching |
| `server/journeys/specs/` and `web/src/**/*.test.ts` | Backend and frontend tests |
| `api/index.py` and `vercel.json` | Vercel function and production build settings |

## Decisions and limitations

- `server/journeys/roads.py` requests a commercial truck route and up to two alternatives from TomTom, using departure time, traffic and gross vehicle weight (35,000 lb plus cargo). If fewer than three distinct paths are available, it tries avoiding toll roads and then eco routing. Each additional path must have at least 8% of its sampled cells outside each earlier route’s buffered path. Some trips have fewer than three options. Checkpoint times use TomTom’s cumulative distance and travel time, with interpolation along the road between progress points. Drive times exclude rest breaks.
- `forecast.py` requests hourly forecasts in batches and samples a corridor grid capped at 96 cells. Grid resolution decreases on long trips. Wind and air temperature use the nearest hour. The map shows the corridor temperature range for the selected hour. Checkpoints show the forecast at arrival. Temperature is informational. Rain including showers and snowfall use the hour ending at or immediately after arrival. Missing risk inputs produce an error. Missing temperature is shown as unavailable.
- `policy.py` applies the highest individual risk, then uses the worse endpoint for each road segment. Shared rain and snow thresholds go to the higher band. Exactly 1 inch of rain or 3 inches of snow per hour remains Severe. See **How risk works** for the complete table.
- No Travel excludes a route. If every route is blocked there is no recommendation. Eligible routes are compared by Severe miles, High miles, mileage-weighted average (0–4), then driving time. Ranking uses unrounded data.
- React Hook Form and Zod validate trip inputs before submission. The React client also validates API results with Zod. It loads the map separately and only changes the grid colors during playback. The API caches plans and grids for five minutes, weather batches for 15 minutes, roads for five minutes and city searches for one day. A tab reuses up to six recent responses for one minute. Django uses a bounded in-memory cache by default. Set REDIS_URL for a shared cache across processes. Duplicate misses within one process are serialized. Separate instances can still make concurrent cold requests.
- [Open-Meteo](https://open-meteo.com/) supplies forecasts and city search with location data from GeoNames. Forecasts are converted to risk bands under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Public services have usage limits and require network access. This assessment is a planning demo, not a safety guarantee.

## Checks

See the [verification guide](docs/verification.md) for test locations, a worked example and a live browser checklist.

After installing both sets of dependencies, run these commands from the repository root.

```sh
(cd server && .venv/bin/python manage.py check && .venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/python -m pytest -q --cov=journeys)
(cd web && npm test && npm run build)
```

The tests use simulated provider responses for reproducible risk boundaries, load changes, route ranking, blocked roads, TomTom errors and cache failures. For a live check, follow the example above, switch routes, open a checkpoint and compare hour 0 with hour 48. Weather and road availability change, so the recommended route can change too.

## Deploy on Vercel

Import the repository root with the Other framework preset. Keep the build and output overrides in vercel.json. Vercel serves web/dist and forwards /api requests to the Python function in api/index.py. The root requirements.txt pins the production dependencies. Docker is a separate local option.

- Configure TOMTOM_API_KEY as a server-side secret in each environment that needs routing. Redeploy after changing it.
- Set DJANGO_SECRET_KEY for Preview and Production using separate random values generated with `openssl rand -hex 48`. Keep these server-side.
- Enable Vercel system environment variables. The Django host list includes the deployment, branch and project production domains supplied by Vercel. Add other domains in ALLOWED_HOSTS as comma-separated hostnames without schemes or spaces.
- For shared caching, set REDIS_URL to a private Redis connection string. Use TLS and dedicated databases for production and preview. Without it, each warm function keeps its own cache. A Redis connection failure falls back to local memory.
- The HTTPS policy applies to the deployment host. Subdomain enforcement and browser preload are intentionally off pending verification of domain ownership and HTTPS on all subdomains.

After deployment, request `/api/cities?q=Detroit` on the preview domain. Run the example trip, check the checkpoint details and move to +48h. Confirm that the comparison and weather requests both return JSON. Review provider quotas before exposing the demo to sustained traffic.
