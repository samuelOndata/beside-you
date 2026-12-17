"""The question picks the drawing, maths is worked out with a graph, and guiding goes one step
at a time."""

import json

import pytest

from halo.reasoning.answer import NEXT_STEP_SCHEMA, parse_answer, web_search_words
from halo.reasoning.choose import kind_of_question
from halo.reasoning.graph import BadFunction, sample
from halo.reasoning.prompt import next_step_prompt


@pytest.mark.parametrize(
    ("question", "kind"),
    [
        ("What is photosynthesis", "idea"),
        ("c'est quoi la photosynthèse ?", "idea"),
        ("Solve 2x + 3 = 11", "working"),
        ("what is 12 * 7", "working"),
        ("Why does my code crash?", "fix"),
        ("Difference between a virus and bacteria", "comparison"),
        ("How does a bill become law", "steps"),
        ("History of the Roman empire", "timeline"),
        ("Tell me more", None),
    ],
)
def test_the_question_says_which_drawing(question: str, kind: str | None) -> None:
    assert kind_of_question(question) == kind


def lesson(layout: str, items: list[dict], **extra: object) -> str:
    half = (len(items) + 1) // 2
    steps = [{"say": "One.", "items": items[:half]}, {"say": "Two.", "items": items[half:]}]
    return json.dumps({"mode": "explain", "title": "T", "layout": layout, "steps": steps, **extra})


def kinds(answer) -> set[str]:  # type: ignore[no-untyped-def]
    return {s.kind for step in answer.steps for s in step.draw}


def test_what_is_becomes_a_map_of_parts_not_a_list() -> None:
    items = [{"text": t, "note": "n"} for t in ("Sunlight", "Water", "CO2", "Sugar", "Oxygen")]
    raw = lesson("steps", items, topic="Photosynthesis")
    listed = parse_answer(raw)
    mapped = parse_answer(raw, question="What is photosynthesis?")
    assert "step" in kinds(listed)  # numbered dots
    assert "step" not in kinds(mapped)
    assert "Photosynthesis" in {s.text for step in mapped.steps for s in step.draw}


def test_maths_is_worked_out_line_by_line_with_the_answer_boxed() -> None:
    items = [
        {"text": "2x + 3 = 11", "note": "the equation"},
        {"text": "2x = 8", "note": "take 3 from both sides"},
        {"text": "x = 4", "note": "divide by 2"},
    ]
    answer = parse_answer(lesson("steps", items), question="Solve 2x + 3 = 11")
    shapes = [s for step in answer.steps for s in step.draw]
    assert [s.text for s in shapes if s.kind == "formula"] == ["2x + 3 = 11", "2x = 8", "x = 4"]
    assert any(s.kind == "box" and s.color == "green" for s in shapes)


def test_a_function_is_plotted_next_to_the_working() -> None:
    items = [{"text": "x² − 4 = 0", "note": "set to zero"}, {"text": "x = ±2", "note": "root"}]
    answer = parse_answer(lesson("working", items, graph="x^2 - 4"))
    shapes = [s for step in answer.steps for s in step.draw]
    assert sum(s.kind == "line" for s in shapes) > 10  # the curve
    assert sum(s.kind == "arrow" for s in shapes) == 2  # the axes
    assert all(0 <= s.x <= 140 and 0 <= s.y <= 100 for s in shapes)


@pytest.mark.parametrize(
    "text", ['__import__("os")', "x.real", "open(1)", "(lambda: 1)()", "x" * 90]
)
def test_only_plain_maths_is_plotted(text: str) -> None:
    with pytest.raises(BadFunction):
        sample(text)


def test_a_curve_has_gaps_where_it_is_not_defined() -> None:
    points = dict(sample("1/x", count=81))
    assert points[0.0] is None and points[1.0] == 1.0


def test_web_search_words_come_only_with_a_lesson() -> None:
    assert web_search_words(lesson("idea", [{"text": "a"}], search="plant cell")) == "plant cell"
    guide = json.dumps({"mode": "guide", "search": "x", "steps": [{"say": "Click."}]})
    assert web_search_words(guide) == ""


def test_a_web_picture_goes_beside_the_drawing() -> None:
    items = [{"text": t} for t in ("Magma", "Vent", "Lava")]
    answer = parse_answer(
        lesson("idea", items, topic="Volcano"), web_picture=("data:image/jpeg;base64,AA", 1.5)
    )
    shapes = [s for step in answer.steps for s in step.draw]
    assert any(s.kind == "picture" for s in shapes)
    assert "From the web" in {s.text for s in shapes}


def test_guiding_asks_for_one_step_from_the_new_screen() -> None:
    prompt = next_step_prompt("turn on dark mode", ["Click Settings."])
    assert "1. Click Settings." in prompt and "ONE next step" in prompt
    assert NEXT_STEP_SCHEMA["properties"]["steps"]["maxItems"] == 1
    finished = json.dumps({"mode": "guide", "finished": True, "steps": [{"say": "All done!"}]})
    answer = parse_answer(finished)
    assert answer.mode == "guide" and answer.steps[0].target is None


def test_learning_questions_are_never_answered_as_clicks() -> None:
    from halo.reasoning.answer import RAW_ANSWER_SCHEMA, schema_for

    modes = lambda schema: {o["properties"]["mode"]["enum"][0] for o in schema["anyOf"]}
    assert "guide" not in modes(schema_for("Solve 3x - 5 = 16"))
    assert "guide" not in modes(schema_for("What is photosynthesis?"))
    assert schema_for("How do I turn on dark mode?") is RAW_ANSWER_SCHEMA


def test_guiding_stops_when_it_goes_round_in_circles() -> None:
    from halo.reasoning.prompt import is_repeat

    assert is_repeat("Click  French.", ["Open languages.", "click french."])
    assert not is_repeat("Click Save.", ["Open languages.", "Click French."])
