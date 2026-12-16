# Verifying a trip

Use the [test commands](../README.md#checks) to reproduce these checks with controlled forecasts.

| Behavior | Tests |
|---|---|
| Required inputs, duplicate cities, load limits and departure times | [Trip form](../web/src/planner/tripForm.test.ts) |
| Truck routing, alternative paths, TomTom progress points, missing credentials, rate limits, cache errors and ETA sampling at 10, 25 and 50 miles | [Planning and API](../server/journeys/specs/test_planning.py) |
| Wind, precipitation, cargo cutoffs, mixed hazards, ranking and ties | [Risk policy](../server/journeys/specs/test_policy.py) |
| One to three cards, selection versus recommendation, blocked routes and drive time differences | [Results](../web/src/planner/Results.test.tsx) |
| Truck position, segment colors, time zones and playback boundaries | [Map calculations](../web/src/atlas/geometry.test.ts) |
| Browser cache expiry, cargo changes and temperature ranges | [Client model](../web/src/planner/model.test.ts) |

## Why arrival time matters

In `test_weather_window_at_shared_crossing`, three simulated trips take two, four and six hours. All cross mile 50. At the first hour the forecast there is 40 mph wind, which is Severe with the 45,000 lb load. The two-hour trip reaches the crossing during that window. The other two miss it. The four-hour option wins because it has the same weather exposure as the six-hour option and takes less time.

## Live browser check

1. Select Denver, Colorado and Salt Lake City, Utah. Choose a future departure, enter 42,000 lb and keep the 25-mile interval.
2. Compare the paths against the cards. Select a different option and check that the recommendation stays on the winning card. The public router may return fewer than three distinct paths.
3. Open a checkpoint, compare its ETA to the next one and check the wind, rain, snow and cargo. Use **How risk works** to verify the rating.
4. Play the forecast, pause at an intermediate hour, jump to hour 48 and replay. The cells follow the selected hour. Road colors still describe arrival conditions.
5. Edit the trip and change the weight. The comparison must use the new load even if the forecast measurements are cached. A change in rating requires the relevant wind and cargo thresholds to be crossed.

Static rendering tests verify card content. Browser checks are still needed for tile loading, map interaction, animation and external service availability.
