from itertools import permutations

import pytest

from journeys.policy import Reading, Score, explain


@pytest.mark.parametrize(
    "channel,limits", [(0, [25, 35, 45, 55]), (1, [0.1, 0.25, 0.5, 1]), (2, [0.5, 1, 2, 3])]
)
@pytest.mark.parametrize("index", range(4))
@pytest.mark.parametrize("offset", [-0.0001, 0, 0.0001])
def test_boundary(channel, limits, index, offset):
    data = [0.0, 0.0, 0.0]
    data[channel] = limits[index] + offset
    inclusive = channel == 0 or index != 3
    expected = index + int(offset > 0 or (offset == 0 and inclusive))
    assert Reading(*data).level(20000) == expected


@pytest.mark.parametrize("load", [1, 29999, 30000, 30001, 39999, 40000, 40001, 45000])
@pytest.mark.parametrize("speed", [34.99, 35, 44, 44.99, 45, 54, 54.99, 55, 70])
def test_load(load, speed):
    if speed >= 55:
        expected = 4
    elif speed >= 45:
        expected = 4 if load > 30000 else 3
    elif speed >= 35:
        expected = 3 if load > 40000 else 2
    else:
        expected = 1
    assert Reading(speed, 0, 0).level(load) == expected


@pytest.mark.parametrize("wind", range(5))
@pytest.mark.parametrize("rain", range(5))
@pytest.mark.parametrize("snow", range(5))
def test_coincident_hazards(wind, rain, snow):
    reading = Reading(
        [0, 26, 36, 48, 60][wind], [0, 0.15, 0.3, 0.6, 1.5][rain], [0, 0.8, 1.4, 2.8, 4][snow]
    )
    assert reading.level(25000) == max(wind, rain, snow)


def test_short_tail_and_weighting():
    score = Score.measure([0, 25, 50, 55], [0, 0, 1, 3], 4000)
    assert score.miles == (25, 25, 0, 5, 0)
    assert score.mean == pytest.approx(40 / 55)


@pytest.mark.parametrize(
    "ahead,behind,reason",
    [
        (Score((0, 0, 0, 99, 0), 500), Score((90, 0, 0, 0, 1), 10), "Avoids"),
        (Score((0, 0, 90, 0, 0), 500), Score((90, 0, 0, 1, 0), 10), "severe"),
        (Score((0, 90, 0, 0, 0), 500), Score((90, 0, 1, 0, 0), 10), "high-risk"),
        (Score((100, 0, 0, 0, 0), 500), Score((90, 0.001, 0, 0, 0), 10), "average"),
        (Score((100, 0, 0, 0, 0), 10), Score((90, 0, 0, 0, 0), 11), "Shortest"),
    ],
)
def test_criteria(ahead, behind, reason):
    for pair in permutations([ahead, behind]):
        ordered = sorted(pair, key=lambda s: s.key)
        assert ordered[0] == ahead
        assert reason in explain(ordered)


def test_no_winner_and_ties():
    blocked = Score((0, 0, 0, 0, 1), 60)
    clear = Score((10, 0, 0, 0, 0), 60)
    assert "No route" in explain([blocked] * 3)
    assert "Equal" in explain([clear] * 3)
    assert "Only one" in explain([clear])


def test_time_difference_matches_rounded_cards():
    scores = [Score((100, 0, 0, 0, 0), seconds) for seconds in [276 * 60 + 20, 371 * 60 - 20]]
    assert "1h 35m" in explain(scores)
