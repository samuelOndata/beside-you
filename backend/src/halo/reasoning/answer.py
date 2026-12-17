"""The one answer format every model adapter returns.

An answer has a mode (explain, whiteboard or guide) and 1 to 6 steps. Each step has
`say` (one or two spoken sentences) plus, depending on the mode:

- explain:    `draw`, the whiteboard shapes sketched while the sentence is spoken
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

from halo.reasoning.choose import choose_layout, kind_of_question
from halo.reasoning.layout import Item, Plan, compose
from halo.reasoning.maths import plain_maths
from halo.reasoning.shapes import BOARD_H, BOARD_W, COLOURS, SHAPE_KINDS, TITLE_BAND, Shape
from halo.vision.picture import crop_picture

Mode = Literal["explain", "whiteboard", "guide"]
MODES: tuple[Mode, ...] = ("explain", "whiteboard", "guide")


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

    @classmethod
    def around(cls, points: list[tuple[float, float]]) -> Box:
        """The smallest box holding every point of a loop."""
        xs = [min(max(x, 0.0), 1.0) for x, _ in points]
        ys = [min(max(y, 0.0), 1.0) for _, y in points]
        return cls(x=min(xs), y=min(ys), w=max(xs) - min(xs), h=max(ys) - min(ys))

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
    title: str = ""  # a few words naming the lesson, written at the top of the board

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
_TEXT = {"type": "string"}


def _steps(properties: dict[str, Any], least: int = 1) -> dict[str, Any]:
    return {
        "type": "array",
        "minItems": least,
        "maxItems": 5,
        "items": {
            "type": "object",
            "properties": {"say": _TEXT, **properties},
            "required": ["say", *properties],
        },
    }


def _lesson(
    layouts: list[str],
    needs: dict[str, Any],
    item_needs: dict[str, Any],
    steps: int,
    items_each: int,
) -> dict[str, Any]:
    """An explanation with one kind of drawing, and everything that kind cannot do without:
    at least this many steps and items in each, or a small model leaves the board almost empty."""
    item = {
        "type": "object",
        "properties": {"text": _TEXT, **item_needs, "note": _TEXT, "icon": _TEXT},
        "required": ["text", *item_needs],
    }
    items = {
        "type": "array",
        "minItems": items_each,
        "maxItems": 8 if "value" in item_needs else 4,
        "items": item,
    }
    return {
        "type": "object",
        "properties": {
            "mode": {"type": "string", "enum": ["explain"]},
            "title": _TEXT,
            "layout": {"type": "string", "enum": layouts},
            **needs,
            "picture": _BOX_1000,
            "search": _TEXT,
            "steps": _steps({"items": items}, steps),
        },
        "required": ["mode", "title", "layout", *needs, "steps"],
    }


# The model never gives positions on the whiteboard: it names a kind of drawing and its items,
# and `layout` places them.
# A calculation: each item is one line of working, its note what was done to get there; a
# function to plot goes in "graph".
_WORKING = _lesson(["working"], {}, {"note": _TEXT}, 2, 1)
_WORKING["properties"].update(formula=_TEXT, graph=_TEXT)

# Guiding, one step at a time: the next control to click, or "finished" with no target.
NEXT_STEP_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "mode": {"type": "string", "enum": ["guide"]},
        "finished": {"type": "boolean"},
        "steps": {
            "type": "array",
            "minItems": 1,
            "maxItems": 1,
            "items": {
                "type": "object",
                "properties": {"say": _TEXT, "target": _BOX_1000},
                "required": ["say"],
            },
        },
    },
    "required": ["mode", "finished", "steps"],
}

RAW_ANSWER_SCHEMA: dict[str, Any] = {
    "anyOf": [
        _lesson(["steps", "fix", "timeline", "cycle"], {}, {}, 3, 1),
        _lesson(["idea"], {"topic": _TEXT}, {}, 2, 2),
        _lesson(["formula"], {"formula": _TEXT}, {}, 2, 1),
        _WORKING,
        _lesson(
            ["comparison"],
            {"sides": {"type": "array", "items": _TEXT, "minItems": 2, "maxItems": 2}},
            {"side": {"type": "string", "enum": ["left", "right"]}},
            2,
            2,
        ),
        _lesson(
            ["chart"],
            {"chart": {"type": "string", "enum": ["bar", "line"]}},
            {"value": {"type": "number"}},
            1,
            3,
        ),
        {
            "type": "object",
            "properties": {
                "mode": {"type": "string", "enum": ["guide"]},
                "steps": _steps({"target": _BOX_1000}),
            },
            "required": ["mode", "steps"],
        },
    ]
}

# Questions that can only be taught, never clicked through ("solve...", "what is..."): small
# models sometimes answer "solve" with guide steps, so they are not offered guiding at all.
EXPLAIN_ONLY_SCHEMA: dict[str, Any] = {"anyOf": RAW_ANSWER_SCHEMA["anyOf"][:-1]}
TEACH_ONLY = ("working", "idea", "comparison", "timeline", "cycle")


def schema_for(question: str) -> dict[str, Any]:
    """The answer format to ask for: lessons only, when the question is plainly about learning."""
    return EXPLAIN_ONLY_SCHEMA if kind_of_question(question) in TEACH_ONLY else RAW_ANSWER_SCHEMA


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
    if (
        isinstance(value, list)
        and len(value) == 4
        and all(isinstance(v, (int, float)) for v in value)
    ):
        box = Box.from_corners_1000(value)
        return box if box.w > 0 and box.h > 0 else None
    return None


def _short(value: Any, limit: int) -> str:
    return str(value or "").strip()[:limit]


def _plan(data: dict[str, Any], raw_steps: list[dict[str, Any]]) -> Plan:
    """Read the kind of drawing and its items, forgiving what small models leave out or repeat."""
    items: list[Item] = []
    seen: set[tuple[str, str, int]] = set()
    for n, raw in enumerate(raw_steps):
        for entry in raw.get("items") or []:
            if not isinstance(entry, dict):
                continue
            item = Item(
                text=plain_maths(_short(entry.get("text"), 60)),
                note=_short(entry.get("note"), 120),
                step=n,
            )
            item.side = 1 if entry.get("side") == "right" else 0
            icon = _short(entry.get("icon"), 8)
            item.icon = icon if icon and not any(c.isalnum() for c in icon) else ""
            value = entry.get("value")
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                item.value = float(value)
            key = (item.text.lower(), item.note.lower(), item.side)
            if item.text and key not in seen:
                seen.add(key)
                items.append(item)
    sides = data.get("sides")
    left, right = sides if isinstance(sides, list) and len(sides) == 2 else ("", "")
    title = _short(data.get("title"), 60)
    return Plan(
        layout=str(data.get("layout") or "steps"),
        items=items,
        formula=plain_maths(_short(data.get("formula"), 160))[:60],
        topic=_short(data.get("topic"), 40) or title,
        sides=(_short(left, 30), _short(right, 30)),
        chart="line" if data.get("chart") == "line" else "bar",
        graph=_short(data.get("graph"), 60),
    )


def web_search_words(text: str) -> str:
    """The few words the model gave to look up a picture on the web, if any."""
    try:
        data = _extract_json(text)
    except AnswerParseError:
        return ""
    if data.get("mode") == "guide":
        return ""
    return _short(data.get("search"), 60)


def parse_answer(
    text: str,
    screenshot: bytes | None = None,
    focus: Box | None = None,
    question: str = "",
    web_picture: tuple[str, float] | None = None,
) -> Answer:
    """Turn raw model output (0-1000 boxes) into a validated Answer (fraction boxes).

    With the screenshot, the lesson can show a piece of it: what the user circled (`focus`),
    or else a picture found on the web, or else the part the model picked. The question
    decides the kind of drawing when its words say what it asks for.
    """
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
                if shape.get("color") not in COLOURS:
                    shape = {**shape, "color": None}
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
    if any(isinstance(raw, dict) and raw.get("items") for raw in raw_steps):
        kept = [raw for raw in raw_steps if isinstance(raw, dict)]
        plan = _plan(data, kept)
        choose_layout(question, plan)
        region = focus or (None if web_picture else _box_or_none(data.get("picture")))
        crop = (
            crop_picture(screenshot, region, ring=focus is not None)
            if screenshot and region
            else None
        )
        if crop:
            plan.picture, plan.picture_ratio = crop
        elif web_picture:
            plan.picture, plan.picture_ratio = web_picture
            plan.picture_label = "From the web"
        for step, shapes in zip(steps, compose(plan, len(steps)), strict=False):
            step.draw = shapes
    else:  # a model that placed its own shapes
        drop_repeats(steps)
        fit_drawing(steps)
    if mode == "guide" and data.get("finished") is True:
        steps = [Step(say=steps[0].say)]  # nothing left to click
    title = str(data.get("title") or "").strip()[:60]
    return Answer(mode=mode, steps=steps, title=title)  # type: ignore[arg-type]


BOARD_MARGIN = 4.0
TEXT_HEIGHT = 7.0  # how tall a line of words, an icon or a step dot is on the board


def drop_repeats(steps: list[Step]) -> None:
    """Tidy what small models tend to get wrong.

    They redraw earlier pieces in the next step (draw each piece once), write a bare symbol
    such as "→" on an arrow (drop it), and shade a big frame around other pieces (outline it).
    """
    seen: set[tuple[str, str, int, int]] = set()
    for step in steps:
        kept = []
        for s in step.draw:
            if s.kind in ("arrow", "line") and not any(c.isalnum() for c in s.text):
                s.text = ""
            key = (s.kind, s.text.strip().lower(), round(s.x / 3), round(s.y / 3))
            if key not in seen:
                seen.add(key)
                kept.append(s)
        step.draw = kept
    shapes = [s for step in steps for s in step.draw]
    for frame in shapes:
        if frame.kind == "box" and frame.fill:
            inside = [
                s
                for s in shapes
                if s is not frame
                and frame.x <= s.x <= frame.x + frame.w
                and frame.y <= s.y <= frame.y + frame.h
            ]
            if len(inside) >= 2:
                frame.fill = False


def fit_drawing(steps: list[Step]) -> None:
    """Make sure the whole drawing lands on the 140 x 100 board.

    Small models sometimes draw in screenshot coordinates (0-1000) or off the edge. When any
    shape falls outside the board, the drawing of every step is scaled and moved as one, so
    it keeps its layout and proportions.
    """
    shapes = [shape for step in steps for shape in step.draw]
    xs: list[float] = []
    ys: list[float] = []
    for s in shapes:
        xs += [s.x, s.x + s.w]
        # Words, icons and step dots take room below their top-left point.
        ys += [
            s.y,
            s.y + max(s.h, TEXT_HEIGHT if s.kind in ("label", "formula", "icon", "step") else 0),
        ]
        if s.to_x is not None:
            xs.append(s.to_x)
        if s.to_y is not None:
            ys.append(s.to_y)
    if not xs or not ys:
        return
    lo_x, hi_x, lo_y, hi_y = min(xs), max(xs), min(ys), max(ys)
    if lo_x >= 0 and lo_y >= TITLE_BAND - 1 and hi_x <= BOARD_W and hi_y <= BOARD_H:
        return
    room_h = BOARD_H - TITLE_BAND - BOARD_MARGIN
    scale = min(
        (BOARD_W - 2 * BOARD_MARGIN) / max(hi_x - lo_x, 1.0),
        room_h / max(hi_y - lo_y, 1.0),
    )
    # Centre the drawing on the sheet, below the title.
    off_x = (BOARD_W - (hi_x - lo_x) * scale) / 2
    off_y = TITLE_BAND + (room_h - (hi_y - lo_y) * scale) / 2
    for s in shapes:
        s.x = round(off_x + (s.x - lo_x) * scale, 2)
        s.y = round(off_y + (s.y - lo_y) * scale, 2)
        s.w = round(s.w * scale, 2)
        s.h = round(s.h * scale, 2)
        if s.to_x is not None:
            s.to_x = round(off_x + (s.to_x - lo_x) * scale, 2)
        if s.to_y is not None:
            s.to_y = round(off_y + (s.to_y - lo_y) * scale, 2)
