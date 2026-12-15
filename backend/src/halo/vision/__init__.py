"""Screen understanding: screenshot + question -> grounded observations."""

from dataclasses import dataclass, field


@dataclass
class Element:
    label: str
    x: float
    y: float
    w: float
    h: float


@dataclass
class Observation:
    summary: str
    elements: list[Element] = field(default_factory=list)
