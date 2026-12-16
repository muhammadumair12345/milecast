"""Assessment thresholds in mph, inches per hour and pounds."""

from bisect import bisect_right
from dataclasses import dataclass
from enum import IntEnum
from math import fsum


class Band(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    STOP = 4


@dataclass(frozen=True, slots=True)
class Reading:
    wind: float
    rain: float
    snow: float

    def factors(self, pounds: int) -> dict[str, Band]:
        wind = Band(bisect_right((25, 35, 45, 55), self.wind))
        if 45 <= self.wind < 55 and pounds > 30000:
            wind = Band.STOP
        elif 35 <= self.wind < 45 and pounds > 40000:
            wind = Band.SEVERE
        return {
            "Wind and cargo"
            if wind > bisect_right((25, 35, 45, 55), self.wind)
            else "Wind": wind,
            "Rain": Band.STOP
            if self.rain > 1
            else Band(bisect_right((0.1, 0.25, 0.5), self.rain)),
            "Snow": Band.STOP if self.snow > 3 else Band(bisect_right((0.5, 1, 2), self.snow)),
        }

    def level(self, pounds: int) -> Band:
        return max(self.factors(pounds).values())


@dataclass(frozen=True)
class Score:
    miles: tuple[float, ...]
    seconds: float

    @classmethod
    def measure(cls, distances: list[float], levels: list[Band], seconds: float):
        bins = [[] for _ in Band]
        for i in range(1, len(distances)):
            bins[max(levels[i - 1], levels[i])].append(distances[i] - distances[i - 1])
        return cls(tuple(fsum(group) for group in bins), seconds)

    @property
    def mean(self):
        return fsum(i * m for i, m in enumerate(self.miles)) / fsum(self.miles)

    @property
    def key(self):
        _, _, high, severe, stop = self.miles
        return (stop, severe, high, self.mean, self.seconds)


def explain(scores: list[Score]) -> str:
    """The runner-up shares every criterion before the deciding one."""
    if scores[0].miles[Band.STOP]:
        return "No route recommended. All options include No Travel conditions. Try a different departure."
    if len(scores) == 1:
        return "Only one truck route was available."
    first, second = scores[:2]
    minutes = round(second.seconds / 60) - round(first.seconds / 60)
    hours, remainder = divmod(minutes, 60)
    saved = (
        f"{hours}h {remainder}m"
        if hours
        else (f"{minutes} min" if minutes else "under a minute")
    )
    reasons = (
        "Avoids the No Travel conditions on the other routes.",
        f"Less severe weather exposure ({first.miles[3]:.1f} mi vs {second.miles[3]:.1f} mi on Route 2).",
        f"Equal severe exposure, fewer high-risk miles ({first.miles[2]:.1f} vs {second.miles[2]:.1f} on Route 2).",
        "Severe and high-risk miles are tied. This route has lower average risk per mile than Route 2.",
        f"Shortest drive at the same weather risk. Saves {saved} compared with Route 2.",
    )
    for a, b, reason in zip(scores[0].key, scores[1].key, reasons, strict=True):
        if a < b:
            return reason
    return "Equal weather risk and drive time. Either of the top two routes scores the same."
