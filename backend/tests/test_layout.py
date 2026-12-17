"""Whatever the model sends, words and boxes must stay on the board and clear of each other."""

import io
import itertools
import json

import pytest
from PIL import Image

from halo.reasoning.answer import Box, parse_answer
from halo.reasoning.layout import CHAR, LAYOUTS, LINE, SMALL_CHAR, SMALL_LINE, wrap
from halo.reasoning.maths import plain_maths
from halo.reasoning.shapes import Shape
from halo.vision.picture import crop_picture

LONG = "Photosynthesis in really quite long words"
NOTE = "a much longer note than anybody asked for, with far too many words in it"


def screenshot() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (1280, 800), "white").save(buf, format="PNG")
    return buf.getvalue()


def lesson(layout: str, count: int, text: str, note: str, **extra: object) -> str:
    items = [
        {
            "text": f"{text} {i}",
            "note": note,
            "icon": "🌱",
            "side": "left" if i % 2 else "right",
            "value": i * 7 - 5,
        }
        for i in range(count)
    ]
    steps = [{"say": "a", "items": items[: count // 2]}, {"say": "b", "items": items[count // 2 :]}]
    data = {
        "mode": "explain",
        "title": "T",
        "layout": layout,
        "topic": text,
        "formula": "E = m × c²",
        "sides": ["One", "Two"],
    }
    return json.dumps({**data, "steps": steps, **extra})


def extent(s: Shape) -> tuple[float, float, float, float]:
    """The room a piece takes, with words measured the way the layout measures them."""
    if s.kind in ("box", "circle", "picture"):
        return (s.x, s.y, s.x + s.w, s.y + s.h)
    if s.kind == "icon":
        return (s.x - 4, s.y, s.x + 4, s.y + 8)
    lines = s.text.split("\n")
    w = max(map(len, lines)) * (SMALL_CHAR if s.small else CHAR)
    h = len(lines) * (SMALL_LINE if s.small else LINE)
    left = s.x - w / 2 if s.center else s.x
    return (left, s.y, left + w, s.y + h)


def overlap(a: tuple[float, ...], b: tuple[float, ...]) -> bool:
    return a[0] < b[2] - 0.05 and b[0] < a[2] - 0.05 and a[1] < b[3] - 0.05 and b[1] < a[3] - 0.05


@pytest.mark.parametrize("picture", [False, True])
@pytest.mark.parametrize(("text", "note"), [("Sun", ""), (LONG, NOTE)])
@pytest.mark.parametrize("count", [1, 2, 3, 4, 5, 6, 8])
@pytest.mark.parametrize("layout", LAYOUTS)
def test_nothing_overlaps_or_leaves_the_board(
    layout: str, count: int, text: str, note: str, picture: bool
) -> None:
    extra = {"picture": [100, 100, 300, 200]} if picture else {}
    answer = parse_answer(lesson(layout, count, text, note, **extra), screenshot())
    shapes = [s for step in answer.steps for s in step.draw]
    assert shapes
    for s in shapes:
        x1, y1, x2, y2 = extent(s)
        assert x1 >= 0 and y1 >= 12 and x2 <= 140 and y2 <= 100, (s.kind, s.text, extent(s))
    words = [s for s in shapes if s.kind in ("label", "formula", "icon")]
    for a, b in itertools.combinations(words, 2):
        assert not overlap(extent(a), extent(b)), (a.text, b.text)
    boxes = [s for s in shapes if s.kind in ("box", "picture")]
    for a, b in itertools.combinations(boxes, 2):
        assert not overlap(extent(a), extent(b)), "two boxes overlap"
    for box in boxes:
        for s in words:
            inside = box.x - 0.05 <= extent(s)[0] and extent(s)[2] <= box.x + box.w + 0.05
            assert not overlap(extent(box), extent(s)) or inside, (
                s.text,
                "crosses the edge of a box",
            )


def test_a_layout_that_cannot_be_filled_falls_back() -> None:
    answer = parse_answer(lesson("chart", 3, "Step", "").replace('"value"', '"other"'))
    assert any(s.kind == "arrow" for step in answer.steps for s in step.draw)


def test_each_item_is_drawn_while_its_step_is_spoken() -> None:
    answer = parse_answer(lesson("steps", 4, "Part", ""))
    words = [[s.text for s in step.draw if s.kind == "label"] for step in answer.steps]
    assert words == [["Part 0", "Part 1"], ["Part 2", "Part 3"]]


def test_the_circled_part_is_shown_on_the_board() -> None:
    answer = parse_answer(
        lesson("idea", 3, "Part", ""), screenshot(), focus=Box(x=0.5, y=0.5, w=0.1, h=0.05)
    )
    pictures = [s for s in answer.steps[0].draw if s.kind == "picture"]
    assert len(pictures) == 1 and (pictures[0].image or "").startswith("data:image/jpeg;base64,")


def test_no_picture_of_the_whole_screen() -> None:
    assert crop_picture(screenshot(), Box(x=0, y=0, w=1, h=1)) is None
    assert crop_picture(b"not a picture", Box(x=0, y=0, w=0.1, h=0.1)) is None


def test_wrap_marks_what_it_leaves_out() -> None:
    assert wrap("one two three", 20, 2, 2) == ["one two", "three"]
    assert wrap("one two three four five", 16, 2, 2)[-1].endswith("…")


def test_a_chart_of_the_same_number_is_not_a_chart() -> None:
    items = [{"text": t, "value": 11} for t in ("Na", "Sodium", "Metal")]
    data = {
        "mode": "explain",
        "title": "T",
        "layout": "chart",
        "steps": [{"say": "a", "items": items}],
    }
    kinds = [s.kind for s in parse_answer(json.dumps(data)).steps[0].draw]
    assert kinds.count("arrow") == 2


@pytest.mark.parametrize(
    ("latex", "plain"),
    [
        (r"x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}", "x = (-b ± √(b² - 4ac)) / 2a"),
        (r"$E = mc^2$", "E = mc²"),
        (r"a_1 \times 10^{-3}", "a₁ × 10⁻³"),
        ("b² − 4ac", "b² − 4ac"),
        ("=C4/B4", "=C4/B4"),
        ("snake_case", "snake_case"),
    ],
)
def test_formulas_are_written_by_hand(latex: str, plain: str) -> None:
    assert plain_maths(latex) == plain
