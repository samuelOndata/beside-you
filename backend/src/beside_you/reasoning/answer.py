"""The one answer format every model adapter returns.

An answer has a mode (explain, whiteboard or guide) and 1 to 6 steps. Each step has
`say` (one or two spoken sentences) plus, depending on the mode:

- explain:    `highlight`, a box around the thing on screen this sentence is about
- whiteboard: `draw`, a few shapes from the small drawing vocabulary
- guide:      `target`, a box around the next control the user should click

Boxes are fractions (0 to 1) of the screenshot, so they survive downscaling and high-DPI
screens. Models are asked for 0-1000 integer corners, the scale Qwen3-VL is trained on,
and `parse_answer` converts them.
"""

from __future__ import annotations

import json
import re
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

Mode = Literal["explain", "whiteboard", "guide"]
MODES: tuple[Mode, ...] = ("explain", "whiteboard", "guide")

ShapeKind = Literal["box", "circle", "arrow", "line", "label", "formula"]
SHAPE_KINDS: tuple[ShapeKind, ...] = ("box", "circle", "arrow", "line", "label", "formula")


class Box(BaseModel):
    """A rectangle as fractions of the screenshot: top-left corner plus size."""

    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    w: float = Field(ge=0, le=1)
    h: float = Field(ge=0, le=1)

    @property
    def center(self) -> tuple[float, float]:
        return (self.x + self.w / 2, self.y + self.h / 2)

    @classmethod
    def from_corners_1000(cls, corners: list[float]) -> Box:
        """Build a box from [x1, y1, x2, y2] on a 0-1000 scale, fixing swapped or stray values."""
        if len(corners) != 4:
            raise ValueError(f"a box needs 4 numbers, got {len(corners)}")
        x1, y1, x2, y2 = (min(max(float(v), 0.0), 1000.0) / 1000.0 for v in corners)
        x1, x2 = sorted((x1, x2))
        y1, y2 = sorted((y1, y2))
        return cls(x=round(x1, 4), y=round(y1, 4), w=round(x2 - x1, 4), h=round(y2 - y1, 4))

    def iou(self, other: Box) -> float:
        ix = max(0.0, min(self.x + self.w, other.x + other.w) - max(self.x, other.x))
        iy = max(0.0, min(self.y + self.h, other.y + other.h) - max(self.y, other.y))
        inter = ix * iy
        union = self.w * self.h + other.w * other.h - inter
        return inter / union if union > 0 else 0.0

    def contains(self, point: tuple[float, float], margin: float = 0.0) -> bool:
        px, py = point
        return (
            self.x - margin <= px <= self.x + self.w + margin
            and self.y - margin <= py <= self.y + self.h + margin
        )


class Shape(BaseModel):
    """One whiteboard shape. Positions are on a 0-100 grid."""

    kind: ShapeKind
    x: float = 0
    y: float = 0
    w: float = 0
    h: float = 0
    to_x: float | None = None
    to_y: float | None = None
    text: str = ""


class Step(BaseModel):
    say: str
    highlight: Box | None = None
    target: Box | None = None
    draw: list[Shape] = Field(default_factory=list)

    @property
    def box(self) -> Box | None:
        """The on-screen box for this step, whichever field the model used."""
        return self.target or self.highlight


class Answer(BaseModel):
    mode: Mode
    steps: list[Step] = Field(min_length=1)

    @field_validator("steps")
    @classmethod
    def _cap_steps(cls, steps: list[Step]) -> list[Step]:
        return steps[:6]

    @property
    def first_box(self) -> Box | None:
        for step in self.steps:
            if step.box is not None:
                return step.box
        return None


class AnswerParseError(ValueError):
    """The model's output could not be turned into an Answer."""


# JSON schema handed to Ollama's structured output (`format`). It describes the raw model
# output, where boxes are [x1, y1, x2, y2] on a 0-1000 scale.
_BOX_1000 = {
    "type": "array",
    "items": {"type": "integer", "minimum": 0, "maximum": 1000},
    "minItems": 4,
    "maxItems": 4,
}
RAW_ANSWER_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        # "whiteboard" is still accepted when parsing, but models now pick one of these two.
        "mode": {"type": "string", "enum": ["explain", "guide"]},
        "steps": {
            "type": "array",
            "minItems": 1,
            "maxItems": 6,
            "items": {
                "type": "object",
                "properties": {
                    "say": {"type": "string"},
                    "highlight": _BOX_1000,
                    "target": _BOX_1000,
                    "draw": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "kind": {"type": "string", "enum": list(SHAPE_KINDS)},
                                "x": {"type": "number"},
                                "y": {"type": "number"},
                                "w": {"type": "number"},
                                "h": {"type": "number"},
                                "to_x": {"type": "number"},
                                "to_y": {"type": "number"},
                                "text": {"type": "string"},
                            },
                            "required": ["kind"],
                        },
                    },
                },
                "required": ["say"],
            },
        },
    },
    "required": ["mode", "steps"],
}

_FENCE = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL)
_THINK = re.compile(r"<think>.*?</think>", re.DOTALL)


def _extract_json(text: str) -> dict[str, Any]:
    text = _THINK.sub("", text).strip()
    fenced = _FENCE.search(text)
    if fenced:
        text = fenced.group(1).strip()
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        raise AnswerParseError("no JSON object in the model output")
    try:
        data = json.loads(text[start : end + 1])
    except json.JSONDecodeError as exc:
        raise AnswerParseError(f"invalid JSON: {exc}") from exc
    if not isinstance(data, dict):
        raise AnswerParseError("the model output is not a JSON object")
    return data


def _box_or_none(value: Any) -> Box | None:
    if value is None:
        return None
    if isinstance(value, dict) and "bbox_2d" in value:  # Qwen's native grounding shape
        value = value["bbox_2d"]
    if isinstance(value, list) and len(value) == 4 and all(isinstance(v, (int, float)) for v in value):
        box = Box.from_corners_1000(value)
        return box if box.w > 0 and box.h > 0 else None
    return None


def parse_answer(text: str) -> Answer:
    """Turn raw model output (0-1000 boxes) into a validated Answer (fraction boxes)."""
    data = _extract_json(text)
    mode = str(data.get("mode", "")).strip().lower()
    if mode not in MODES:
        raise AnswerParseError(f"unknown mode {mode!r}")
    raw_steps = data.get("steps")
    if not isinstance(raw_steps, list) or not raw_steps:
        raise AnswerParseError("no steps")

    steps: list[Step] = []
    for raw in raw_steps:
        if not isinstance(raw, dict):
            continue
        shapes = []
        for shape in raw.get("draw") or []:
            if isinstance(shape, dict) and shape.get("kind") in SHAPE_KINDS:
                try:
                    shapes.append(Shape.model_validate(shape))
                except ValueError:
                    pass
        steps.append(
            Step(
                say=str(raw.get("say", "")).strip(),
                highlight=_box_or_none(raw.get("highlight")),
                target=_box_or_none(raw.get("target")),
                draw=shapes,
            )
        )
    steps = [s for s in steps if s.say or s.box or s.draw]
    if not steps:
        raise AnswerParseError("no usable steps")
    fit_drawing(steps)
    return Answer(mode=mode, steps=steps)  # type: ignore[arg-type]


BOARD_MARGIN = 4.0


def fit_drawing(steps: list[Step]) -> None:
    """Make sure the whole drawing lands on the 0-100 board.

    Small models sometimes draw in screenshot coordinates (0-1000) or off the edge. When any
    shape falls outside the board, the drawing of every step is scaled and moved as one, so
    it keeps its layout and proportions.
    """
    shapes = [shape for step in steps for shape in step.draw]
    xs: list[float] = []
    ys: list[float] = []
    for s in shapes:
        xs += [s.x, s.x + s.w]
        ys += [s.y, s.y + s.h]
        if s.to_x is not None:
            xs.append(s.to_x)
        if s.to_y is not None:
            ys.append(s.to_y)
    if not xs or not ys:
        return
    lo_x, hi_x, lo_y, hi_y = min(xs), max(xs), min(ys), max(ys)
    if lo_x >= 0 and lo_y >= 0 and hi_x <= 100 and hi_y <= 100:
        return
    span = max(hi_x - lo_x, hi_y - lo_y, 1.0)
    scale = (100 - 2 * BOARD_MARGIN) / span
    for s in shapes:
        s.x = round(BOARD_MARGIN + (s.x - lo_x) * scale, 2)
        s.y = round(BOARD_MARGIN + (s.y - lo_y) * scale, 2)
        s.w = round(s.w * scale, 2)
        s.h = round(s.h * scale, 2)
        if s.to_x is not None:
            s.to_x = round(BOARD_MARGIN + (s.to_x - lo_x) * scale, 2)
        if s.to_y is not None:
            s.to_y = round(BOARD_MARGIN + (s.to_y - lo_y) * scale, 2)
