import json

import httpx
import pytest

from halo.evaluation import lands_on, score_case
from halo.providers.base import VisionRequest
from halo.providers.ollama import OllamaVision
from halo.reasoning.answer import AnswerParseError, Box, parse_answer


def test_box_from_0_1000_corners() -> None:
    box = Box.from_corners_1000([100, 200, 300, 600])
    assert box.x == pytest.approx(0.1)
    assert box.y == pytest.approx(0.2)
    assert box.w == pytest.approx(0.2)
    assert box.h == pytest.approx(0.4)


def test_box_fixes_swapped_and_out_of_range_corners() -> None:
    box = Box.from_corners_1000([300, 1200, 100, -5])
    assert (box.x, box.y) == (pytest.approx(0.1), 0.0)
    assert box.w == pytest.approx(0.2)
    assert box.h == pytest.approx(1.0)


def test_parse_guide_answer() -> None:
    raw = json.dumps(
        {
            "mode": "guide",
            "steps": [
                {"say": "Click the green play button.", "target": [900, 10, 930, 40]},
                {"say": "Watch the terminal.", "target": [50, 800, 950, 950]},
            ],
        }
    )
    answer = parse_answer(raw)
    assert answer.mode == "guide"
    assert len(answer.steps) == 2
    assert answer.first_box is not None
    assert answer.first_box.x == pytest.approx(0.9)


def test_parse_tolerates_fences_thinking_and_bbox_2d() -> None:
    raw = (
        "<think>hmm</think>Here you go:\n```json\n"
        '{"mode": "Explain", "steps": [{"say": "This is the spike.", '
        '"highlight": {"bbox_2d": [10, 10, 20, 20]}}]}\n```'
    )
    answer = parse_answer(raw)
    assert answer.mode == "explain"
    assert answer.steps[0].highlight is not None


def test_parse_whiteboard_keeps_known_shapes_only() -> None:
    raw = json.dumps(
        {
            "mode": "whiteboard",
            "steps": [
                {
                    "say": "Money grows on its growth.",
                    "draw": [
                        {"kind": "box", "x": 10, "y": 10, "w": 20, "h": 10, "text": "100"},
                        {"kind": "spiral"},
                        {"kind": "arrow", "x": 30, "y": 15, "to_x": 50, "to_y": 15},
                    ],
                }
            ],
        }
    )
    answer = parse_answer(raw)
    assert [s.kind for s in answer.steps[0].draw] == ["box", "arrow"]


@pytest.mark.parametrize(
    "raw",
    ["no json here", '{"mode": "dance", "steps": [{"say": "x"}]}', '{"mode": "guide", "steps": []}'],
)
def test_parse_rejects_bad_output(raw: str) -> None:
    with pytest.raises(AnswerParseError):
        parse_answer(raw)


def test_degenerate_box_is_dropped() -> None:
    answer = parse_answer('{"mode": "explain", "steps": [{"say": "hi", "highlight": [5, 5, 5, 5]}]}')
    assert answer.steps[0].highlight is None


def test_lands_on() -> None:
    expected = Box(x=0.5, y=0.5, w=0.1, h=0.1)
    assert lands_on(Box(x=0.52, y=0.52, w=0.02, h=0.02), expected)  # centre inside
    assert lands_on(Box(x=0.48, y=0.48, w=0.14, h=0.14), expected)  # big overlap
    assert not lands_on(Box(x=0.1, y=0.1, w=0.05, h=0.05), expected)


def test_score_guide_uses_first_target_only() -> None:
    expected = Box(x=0.5, y=0.5, w=0.1, h=0.1)
    answer = parse_answer(
        '{"mode": "guide", "steps": [{"say": "a", "target": [0, 0, 50, 50]},'
        '{"say": "b", "target": [510, 510, 590, 590]}]}'
    )
    score = score_case(answer, "guide", expected)
    assert score.mode_ok and not score.pointing_ok


def test_score_explain_accepts_any_highlight() -> None:
    expected = Box(x=0.5, y=0.5, w=0.1, h=0.1)
    answer = parse_answer(
        '{"mode": "explain", "steps": [{"say": "a", "highlight": [0, 0, 50, 50]},'
        '{"say": "b", "highlight": [510, 510, 590, 590]}]}'
    )
    assert score_case(answer, "explain", expected).pointing_ok


def test_score_whiteboard_needs_a_drawing() -> None:
    drawn = parse_answer(
        '{"mode": "whiteboard", "steps": [{"say": "a", "draw": [{"kind": "label", "text": "x"}]}]}'
    )
    talk_only = parse_answer('{"mode": "whiteboard", "steps": [{"say": "a"}]}')
    assert score_case(drawn, "whiteboard", None).pointing_ok
    assert not score_case(talk_only, "whiteboard", None).pointing_ok
    assert not score_case(None, "whiteboard", None).mode_ok


def test_prompt_hints() -> None:
    from halo.reasoning.prompt import user_prompt

    assert "circled" in user_prompt("What is this?", circled=True, pointer=(0.5, 0.5))
    assert "[250, 750]" in user_prompt("What is this?", pointer=(0.25, 0.75))
    assert user_prompt(" Why? ") == "Why?"


async def test_ollama_adapter_sends_image_and_schema() -> None:
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        return httpx.Response(
            200,
            json={"message": {"content": '{"mode": "guide", "steps": [{"say": "Click Run.", "target": [1,1,9,9]}]}'}},
        )

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    provider = OllamaVision(url="http://ollama.test", model="qwen3-vl:4b", client=client)
    answer = await provider.answer(VisionRequest(image_png=b"\x89PNG", question="How do I run this?", circled=True))
    await provider.aclose()

    assert answer.mode == "guide"
    assert seen["model"] == "qwen3-vl:4b"
    assert seen["stream"] is False and seen["think"] is False
    assert {o["properties"]["mode"]["enum"][0] for o in seen["format"]["anyOf"]} == {"explain", "guide"}
    user = seen["messages"][-1]
    assert user["images"] and "circled" in user["content"]


async def test_ollama_adapter_streams_chunks() -> None:
    lines = [
        {"message": {"content": '{"mode": '}, "done": False},
        {"message": {"content": '"explain"}'}, "done": False},
        {"message": {"content": ""}, "done": True},
    ]
    body = "\n".join(json.dumps(line) for line in lines)
    client = httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(200, text=body)))
    provider = OllamaVision(url="http://ollama.test", client=client)
    chunks = [c async for c in provider.stream(VisionRequest(image_png=b"x", question="q"))]
    await provider.aclose()
    assert "".join(chunks) == '{"mode": "explain"}'


def test_drawing_in_screen_units_is_fitted_onto_the_board() -> None:
    answer = parse_answer(
        '{"mode": "explain", "steps": ['
        '{"say": "a", "draw": [{"kind": "box", "x": 220, "y": 280, "w": 300, "h": 40, "text": "Mouth"}]},'
        '{"say": "b", "draw": [{"kind": "arrow", "x": 220, "y": 320, "to_x": 380, "to_y": 560}]}]}'
    )
    shapes = [s for step in answer.steps for s in step.draw]
    for s in shapes:
        for v in (s.x, s.x + s.w, s.to_x or 0):
            assert 0 <= v <= 140
        for v in (s.y, s.y + s.h, s.to_y or 0):
            assert 0 <= v <= 100
    box, arrow = shapes
    assert box.y == 13  # the drawing sits just under the title band, centred across the sheet
    assert 0 < box.x < 70
    assert arrow.x == box.x  # layout kept


def test_drawing_already_on_the_board_is_left_alone() -> None:
    answer = parse_answer('{"mode": "explain", "steps": [{"say": "a", "draw": [{"kind": "box", "x": 10, "y": 20, "w": 30, "h": 15}]}]}')
    box = answer.steps[0].draw[0]
    assert (box.x, box.y, box.w, box.h) == (10, 20, 30, 15)


def test_colours_icons_steps_and_title_come_through() -> None:
    answer = parse_answer(
        '{"mode": "explain", "title": "The water cycle", "steps": [{"say": "a", "draw": ['
        '{"kind": "icon", "x": 8, "y": 16, "text": "☀️"},'
        '{"kind": "box", "x": 8, "y": 70, "w": 36, "h": 14, "text": "Sea", "color": "blue", "fill": true},'
        '{"kind": "step", "x": 52, "y": 44, "text": "1", "color": "pink"}]}]}'
    )
    icon, sea, step = answer.steps[0].draw
    assert answer.title == "The water cycle"
    assert icon.kind == "icon" and sea.color == "blue" and sea.fill is True
    assert step.kind == "step" and step.color is None  # unknown colour falls back to grey


def test_pieces_redrawn_in_a_later_step_are_drawn_once() -> None:
    answer = parse_answer(
        '{"mode": "explain", "steps": ['
        '{"say": "a", "draw": [{"kind": "box", "x": 10, "y": 10, "w": 20, "h": 10, "text": "Mouth"}]},'
        '{"say": "b", "draw": [{"kind": "box", "x": 10, "y": 10, "w": 20, "h": 10, "text": "Mouth"},'
        '{"kind": "box", "x": 10, "y": 40, "w": 20, "h": 10, "text": "Stomach"}]}]}'
    )
    assert [s.text for s in answer.steps[1].draw] == ["Stomach"]


def test_bare_arrow_symbols_and_shaded_frames_are_tidied() -> None:
    answer = parse_answer(
        '{"mode": "explain", "steps": [{"say": "a", "draw": ['
        '{"kind": "box", "x": 5, "y": 15, "w": 60, "h": 80, "text": "Parts", "fill": true},'
        '{"kind": "box", "x": 10, "y": 20, "w": 20, "h": 10, "text": "Mouth"},'
        '{"kind": "arrow", "x": 10, "y": 30, "to_x": 10, "to_y": 40, "text": "→"},'
        '{"kind": "box", "x": 10, "y": 40, "w": 20, "h": 10, "text": "Stomach"}]}]}'
    )
    frame, _, arrow, _ = answer.steps[0].draw
    assert frame.fill is False
    assert arrow.text == ""
