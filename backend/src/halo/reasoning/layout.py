"""Place a lesson on the whiteboard.

The model says what to teach: a kind of drawing and a few short items per step. This module
decides where everything goes, so words never land on top of each other whatever the model is.

Kinds of drawing:
- steps:      one thing after another, joined by arrows
- cycle:      a loop that comes back to its start
- comparison: two columns
- chart:      bars or a line, from numbers
- formula:    the formula on top, what its parts mean underneath
- idea:       one thing on top, what it is made of or what follows from it underneath
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

from halo.reasoning.shapes import BOARD_H, BOARD_W, TITLE_BAND, Colour, Shape

LAYOUTS = ("steps", "cycle", "comparison", "chart", "formula", "idea")
PALETTE: tuple[Colour, ...] = ("blue", "orange", "green", "purple", "red", "grey")

# Sizes on the board. Letters are measured a little wide, so real words always fit.
CHAR, LINE = 2.3, 5.6
SMALL_CHAR, SMALL_LINE = 1.95, 4.8
ICON = 9.0
PAD = 2.2
MAX_ITEMS = 6


@dataclass
class Item:
    text: str
    note: str = ""
    icon: str = ""
    color: Colour | None = None
    side: int = 0  # comparison: 0 for the left column, 1 for the right one
    value: float | None = None  # chart
    step: int = 0


@dataclass
class Plan:
    layout: str
    items: list[Item]
    formula: str = ""
    topic: str = ""
    sides: tuple[str, str] = ("", "")
    chart: str = "bar"
    picture: str = ""  # data URI of a piece of the user's screen
    picture_ratio: float = 1.0  # its width over its height


@dataclass
class Area:
    x: float
    y: float
    w: float
    h: float


@dataclass
class Node:
    """A box with an icon, a few words and a smaller note, all centred in it."""

    icon: str
    text: list[str]
    note: list[str]
    color: Colour
    x: float = 0
    y: float = 0
    w: float = 0
    h: float = 0
    big: bool = False
    tight: bool = False  # smaller words, so that a long one is not cut in two
    beside: bool = False  # a wide box has its icon on the left instead of on top

    @property
    def need(self) -> float:
        return (ICON if self.icon and not self.beside else 0) + len(self.text) * LINE + len(self.note) * SMALL_LINE + 2 * PAD

    def shapes(self) -> list[Shape]:
        middle = self.x + self.w / 2 + (5 if self.icon and self.beside else 0)
        y = self.y + (self.h - self.need) / 2 + PAD
        out = [Shape(kind="box", x=self.x, y=self.y, w=self.w, h=self.h, color=self.color, fill=True)]
        if self.icon and self.beside:
            out.append(Shape(kind="icon", x=self.x + 7, y=self.y + self.h / 2 - 4, text=self.icon, center=True))
        elif self.icon:
            out.append(Shape(kind="icon", x=middle, y=y, text=self.icon, center=True))
            y += ICON
        if self.text:
            kind = "formula" if self.big else "label"
            out.append(Shape(kind=kind, x=middle, y=y, w=self.w - (16 if self.beside else 2), text="\n".join(self.text), small=self.tight, center=True))
            y += len(self.text) * LINE
        if self.note:
            out.append(Shape(kind="label", x=middle, y=y, w=self.w - (16 if self.beside else 2), text="\n".join(self.note), small=True, center=True))
        return [_round(s) for s in out]


@dataclass
class Sketch:
    """Shapes by step, in the order they are drawn."""

    steps: int
    drawn: dict[int, list[Shape]] = field(default_factory=dict)

    def add(self, step: int, *shapes: Shape) -> None:
        self.drawn.setdefault(min(max(step, 0), self.steps - 1), []).extend(shapes)


def _round(s: Shape) -> Shape:
    for name in ("x", "y", "w", "h", "to_x", "to_y"):
        v = getattr(s, name)
        if v is not None:
            setattr(s, name, round(v, 2))
    return s


def wrap(text: str, width: float, char: float, max_lines: int) -> list[str]:
    """Break words into lines that fit `width`. What does not fit in `max_lines` ends in "…"."""
    room = max(4, int(width / char))
    lines: list[str] = []
    for word in re.sub(r"\s+", " ", text).strip().split(" "):
        while len(word) > room:  # a very long word is cut across lines
            if lines and len(word) > 2 * room and len(lines[-1]) + 1 < room - 2:
                take = room - len(lines[-1]) - 2
                lines[-1] += " " + word[:take] + "-"
            else:
                # Code and addresses read best when cut after a sign: "console.log(" + "total())"
                signs = [m.end() for m in re.finditer(r"[.(/_=]", word[:room])]
                take = signs[-1] if signs and signs[-1] >= room // 2 else min(room - 1, len(word) - 3)
                lines.append(word[:take] + ("" if take in signs else "-"))
            word = word[take:]
        if lines and len(lines[-1]) + 1 + len(word) <= room:
            lines[-1] += " " + word
        elif word:
            lines.append(word)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        lines[-1] = lines[-1][: room - 1].rstrip(" ,;:-") + "…"
    return lines


def make_node(item: Item, width: float, color: Colour, room: float) -> Node:
    """A node `width` wide and at most `room` tall. When it is too tall the icon goes before any
    word of the note does, and the note before any word of the name."""
    beside = bool(item.icon) and width >= 50
    inner = width - (16 if beside else 2 * PAD)
    longest = max((len(word) for word in item.text.split()), default=0)
    tight = longest > int(inner / CHAR)
    text = wrap(item.text, inner, SMALL_CHAR if tight else CHAR, 3)
    note = wrap(item.note, inner, SMALL_CHAR, 4) if item.note else []
    node = Node(item.icon, text, note, item.color or color, w=width, tight=tight, beside=beside)
    if node.need > room and not beside:
        node.icon = ""
    while node.need > room and node.note:
        node.note = wrap(item.note, inner, SMALL_CHAR, len(node.note) - 1) if len(node.note) > 1 else []
    while node.need > room and len(node.text) > 1:
        node.text = wrap(item.text, inner, SMALL_CHAR if tight else CHAR, len(node.text) - 1)
    if item.icon and not node.icon and node.need + ICON <= room:
        node.icon = item.icon
    node.h = node.need
    return node


def _border(node: Node, towards: tuple[float, float], gap: float = 1.6) -> tuple[float, float]:
    """Where a line from the middle of a node to a point leaves it, plus a little air."""
    cx, cy = node.x + node.w / 2, node.y + node.h / 2
    dx, dy = towards[0] - cx, towards[1] - cy
    reach = math.hypot(dx, dy) or 1.0
    scale = min(
        (node.w / 2) / abs(dx) if dx else math.inf,
        (node.h / 2) / abs(dy) if dy else math.inf,
    )
    scale += gap / reach
    return cx + dx * scale, cy + dy * scale


def join(a: Node, b: Node, color: Colour = "grey", flow: bool = True) -> Shape:
    """An arrow from one node to another, touching neither."""
    ca, cb = (a.x + a.w / 2, a.y + a.h / 2), (b.x + b.w / 2, b.y + b.h / 2)
    (x, y), (to_x, to_y) = _border(a, cb), _border(b, ca)
    return _round(Shape(kind="arrow", x=x, y=y, to_x=to_x, to_y=to_y, color=color, motion="flow" if flow else None))


def _colours(items: list[Item]) -> list[Colour]:
    return [item.color or PALETTE[i % len(PALETTE)] for i, item in enumerate(items)]


def draw_steps(plan: Plan, area: Area, sketch: Sketch) -> None:
    """Left to right, then back on the next row like a winding path, so arrows stay short."""
    items = plan.items
    cols = min(len(items), 3 if area.w > 100 else 2)
    if len(items) == 4:
        cols = 2
    if area.w <= 100 and len(items) <= 3:
        cols = 1  # next to a picture, two or three steps read best from top to bottom
    rows = math.ceil(len(items) / cols)
    gap_x, gap_y = 12.0, 9.0
    width = min((area.w - gap_x * (cols - 1)) / cols, 46 if cols > 1 else 60)
    room = (area.h - gap_y * (rows - 1)) / rows
    nodes = [make_node(item, width, c, room) for item, c in zip(items, _colours(items), strict=True)]
    heights = [max(n.h for n in nodes[r * cols : (r + 1) * cols]) for r in range(rows)]
    y = area.y + (area.h - sum(heights) - gap_y * (rows - 1)) / 2
    left = area.x + (area.w - cols * width - (cols - 1) * gap_x) / 2
    for r in range(rows):
        for i, node in enumerate(nodes[r * cols : (r + 1) * cols]):
            col = i if r % 2 == 0 else cols - 1 - i
            node.x, node.y, node.h = left + col * (width + gap_x), y, heights[r]
        y += heights[r] + gap_y
    for i, (item, node) in enumerate(zip(items, nodes, strict=True)):
        if i:
            sketch.add(item.step, join(nodes[i - 1], node))
        sketch.add(item.step, *node.shapes())


def draw_cycle(plan: Plan, area: Area, sketch: Sketch) -> None:
    items = plan.items[:5]
    n = len(items)
    width = (38.0 if n <= 4 else 36.0) if area.w > 100 else 26.0
    room = 31.0 if n <= 4 else 21.0
    nodes = [make_node(item, width, c, room) for item, c in zip(items, _colours(items), strict=True)]
    tall = max(node.h for node in nodes)
    rx, ry = (area.w - width) / 2, (area.h - tall) / 2
    for i, node in enumerate(nodes):
        a = -math.pi / 2 + 2 * math.pi * i / n
        node.x = area.x + area.w / 2 + rx * math.cos(a) - width / 2
        node.y = area.y + area.h / 2 + ry * math.sin(a) - node.h / 2
    for i, (item, node) in enumerate(zip(items, nodes, strict=True)):
        if i:
            sketch.add(item.step, join(nodes[i - 1], node))
        sketch.add(item.step, *node.shapes())
    sketch.add(items[-1].step, join(nodes[-1], nodes[0]))


def draw_comparison(plan: Plan, area: Area, sketch: Sketch) -> None:
    gap = 10.0
    width = (area.w - gap) / 2
    head_h = LINE + 2 * PAD
    top = area.y + head_h + 4
    middle = area.x + area.w / 2
    divider = Shape(kind="line", x=middle, y=area.y, to_x=middle, to_y=top, color="grey")
    for side in (0, 1):
        color: Colour = ("blue", "orange")[side]  # type: ignore[assignment]
        items = [i for i in plan.items if i.side == side][:4]
        x = area.x + side * (width + gap)
        first = items[0].step if items else 0
        head = Node("", wrap(plan.sides[side], width - 2 * PAD, CHAR, 1), [], color, x, area.y, width, head_h)
        sketch.add(first, *head.shapes())
        if side == 0:
            sketch.add(first, divider)
        if not items:
            continue
        room = (area.y + area.h - top - 3 * (len(items) - 1)) / len(items)
        y = top
        for item in items:
            item.color = None
            if item.note and item.text.lower() == plan.sides[side].lower():  # says the heading again
                item = Item(item.note, "", item.icon, side=side, step=item.step)
            node = make_node(item, width, "grey", room)
            node.x, node.y = x, y
            sketch.add(item.step, *node.shapes())
            y += node.h + 3
            divider.to_y = round(max(divider.to_y or 0, y - 3), 2)  # as long as the longer column


def draw_tree(plan: Plan, area: Area, sketch: Sketch) -> None:
    """The topic (or the formula) on top, its parts in a row underneath, joined to it."""
    items = plan.items[:4]
    head_text = plan.formula or plan.topic
    head_w = min(area.w, max(40.0, len(head_text) * (CHAR + 0.35) + 8))
    head = Node("", wrap(head_text, head_w - 2 * PAD, CHAR + 0.35, 2), [], "grey", w=head_w, big=bool(plan.formula))
    head.h = head.need + 2
    n = len(items)
    gap = 5.0
    width = min((area.w - gap * (n - 1)) / n, 44)
    room = area.h - head.h - 13
    nodes = [make_node(item, width, c, room) for item, c in zip(items, _colours(items), strict=True)]
    tall = max(node.h for node in nodes)
    top = area.y + max(0.0, (area.h - head.h - 13 - tall) / 2)
    head.x, head.y = area.x + (area.w - head_w) / 2, top
    sketch.add(0, *head.shapes())
    left = area.x + (area.w - n * width - (n - 1) * gap) / 2
    for i, (item, node) in enumerate(zip(items, nodes, strict=True)):
        node.x, node.y, node.h = left + i * (width + gap), head.y + head.h + 13, tall
        middle = node.x + width / 2
        start = min(max(middle, head.x + 4), head.x + head_w - 4)
        arrow = Shape(kind="arrow", x=start, y=head.y + head.h + 1.5, to_x=middle, to_y=node.y - 1.5, color=node.color)
        sketch.add(item.step, _round(arrow), *node.shapes())


def draw_chart(plan: Plan, area: Area, sketch: Sketch) -> None:
    items = [i for i in plan.items if i.value is not None]
    notes = [i for i in items if i.note][:3]
    plot = Area(area.x + 2, area.y + 7, area.w * (0.64 if notes else 1) - 4, area.h - 20)
    values = [float(i.value or 0) for i in items]
    top, low = max(*values, 0.0), min(*values, 0.0)
    span = (top - low) or 1.0
    base = plot.y + plot.h * top / span
    slot = plot.w / len(items)
    sketch.add(
        0,
        _round(Shape(kind="line", x=plot.x, y=plot.y - 4, to_x=plot.x, to_y=plot.y + plot.h, color="grey")),
        _round(Shape(kind="line", x=plot.x, y=base, to_x=plot.x + plot.w, to_y=base, color="grey")),
    )
    before: tuple[float, float] | None = None
    for i, (item, v) in enumerate(zip(items, values, strict=True)):
        middle = plot.x + slot * (i + 0.5)
        y = plot.y + plot.h * (top - v) / span
        color = item.color or ("orange" if item.note else "blue")
        if plan.chart == "line":
            if before:
                sketch.add(item.step, _round(Shape(kind="line", x=before[0], y=before[1], to_x=middle, to_y=y, color="blue")))
            sketch.add(item.step, _round(Shape(kind="circle", x=middle - 1.4, y=y - 1.4, w=2.8, h=2.8, color=color, fill=True)))
            before = (middle, y)
        else:
            bar = Shape(kind="box", x=middle - slot * 0.3, y=min(y, base), w=slot * 0.6, h=max(abs(base - y), 0.8))
            bar.color, bar.fill, bar.motion = color, True, "grow"
            sketch.add(item.step, _round(bar))
        above = min(y, base) - 6.2
        if plan.chart == "line":  # clear of the line: above a peak, below anything else
            near = values[max(i - 1, 0) : i + 2]
            if v < max(near) and y + 2 + SMALL_LINE < plot.y + plot.h:
                above = y + 2
        number = Shape(kind="label", x=middle, y=above, w=slot, text=f"{v:,g}", small=True, center=True, color=color)
        name = "\n".join(wrap(item.text, slot - 1, SMALL_CHAR, 2))
        label = Shape(kind="label", x=middle, y=plot.y + plot.h + 1.5, w=slot, text=name, small=True, center=True)
        sketch.add(item.step, _round(number), _round(label))
    if notes:
        x = plot.x + plot.w + 5
        width = area.x + area.w - x
        room = (area.h - 4 * (len(notes) - 1)) / len(notes)
        nodes = [make_node(Item(n.text, n.note, n.icon), width, n.color or "orange", room) for n in notes]
        y = area.y + (area.h - sum(n.h for n in nodes) - 4 * (len(nodes) - 1)) / 2
        for item, node in zip(notes, nodes, strict=True):
            node.x, node.y = x, y
            y += node.h + 4
            sketch.add(item.step, *node.shapes())


def settle(plan: Plan) -> None:
    """Fall back to a kind of drawing the items can fill."""
    plan.items = plan.items[: 8 if plan.layout == "chart" else MAX_ITEMS + 2 if plan.layout == "comparison" else MAX_ITEMS]
    n = len(plan.items)
    if plan.layout == "chart":
        # Small models like charts too much: without three named points that differ, it is none.
        points = {i.text.lower(): i.value for i in plan.items if i.value is not None}
        if len(points) < 3 or len(set(points.values())) < 2:
            plan.layout = "formula" if plan.formula else "steps"
    if plan.layout == "comparison" and not (all(plan.sides) and {i.side for i in plan.items} == {0, 1}):
        plan.layout = "idea"
    if plan.layout == "formula" and not plan.formula:
        plan.layout = "idea"
    if plan.layout == "cycle" and n < 3:
        plan.layout = "steps"
    if plan.layout not in LAYOUTS or (plan.layout == "idea" and not plan.topic):
        plan.layout = "steps"
    if plan.layout == "idea" and n > 4:
        plan.layout = "steps"


def compose(plan: Plan, steps: int) -> list[list[Shape]]:
    """The shapes to draw during each step, all inside the board and clear of each other."""
    sketch = Sketch(max(steps, 1))
    if not plan.items:
        return [[] for _ in range(steps)]
    settle(plan)
    area = Area(6, TITLE_BAND + 4, BOARD_W - 12, BOARD_H - TITLE_BAND - 9)
    # A picture only where enough room is left beside it.
    most = {"steps": 4, "cycle": 4, "formula": 3, "idea": 3}.get(plan.layout, 0)
    if plan.picture and len(plan.items) <= most:
        width, height = 38.0, 38.0 / plan.picture_ratio
        if height > 46:
            width, height = 46 * plan.picture_ratio, 46.0
        y = area.y + (area.h - height) / 2
        sketch.add(
            0,
            _round(Shape(kind="picture", x=area.x, y=y, w=width, h=height, image=plan.picture)),
            _round(Shape(kind="label", x=area.x + width / 2, y=y - 6.4, w=width + 4, text="On your screen", small=True, center=True)),
        )
        area = Area(area.x + width + 7, area.y, area.w - width - 7, area.h)
    draw = {"steps": draw_steps, "cycle": draw_cycle, "comparison": draw_comparison, "chart": draw_chart}
    draw.get(plan.layout, draw_tree)(plan, area, sketch)
    return [sketch.drawn.get(i, []) for i in range(steps)]
