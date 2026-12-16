"""What can be drawn on the whiteboard: a landscape sheet, 140 units wide and 100 tall."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

ShapeKind = Literal["box", "circle", "arrow", "line", "label", "formula", "icon", "step", "picture"]
SHAPE_KINDS: tuple[ShapeKind, ...] = (
    "box", "circle", "arrow", "line", "label", "formula", "icon", "step", "picture",
)
Colour = Literal["green", "blue", "orange", "red", "purple", "grey"]
COLOURS: tuple[Colour, ...] = ("green", "blue", "orange", "red", "purple", "grey")

BOARD_W = 140.0
BOARD_H = 100.0
TITLE_BAND = 13.0  # the top strip of the sheet is kept for the lesson's title


class Shape(BaseModel):
    """One whiteboard shape. `icon` is one emoji; `step` a numbered dot; `picture` a piece of
    the user's own screen. Words may hold several lines."""

    kind: ShapeKind
    x: float = 0
    y: float = 0
    w: float = 0
    h: float = 0
    to_x: float | None = None
    to_y: float | None = None
    text: str = ""
    color: Colour | None = None
    fill: bool = False
    small: bool = False
    center: bool = False  # x is the middle of the words instead of their left end
    motion: Literal["flow", "grow"] | None = None  # dots run along an arrow; a bar rises
    image: str | None = None  # data URI, for a picture
