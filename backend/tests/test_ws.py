"""The WebSocket the desktop app talks to, with a fake model in place of Ollama."""

import asyncio
import base64
import io
import json
from pathlib import Path

import httpx
import jsonschema
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from halo.main import app, friendly_error, spoken_question
from halo.providers.base import VisionRequest
from halo.reasoning.answer import Answer, parse_answer
from halo.vision.markup import LOOP_COLOUR, prepare_screenshot
from halo.voice.stt import Heard, decode_wav

SCHEMA = json.loads((Path(__file__).parents[2] / "protocol" / "messages.schema.json").read_text())


def check(message: dict) -> dict:
    jsonschema.validate(message, SCHEMA)
    return message


def png_b64(w: int = 200, h: int = 100) -> str:
    buf = io.BytesIO()
    Image.new("RGB", (w, h), "white").save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


class FakeProvider:
    name = "fake"
    model = "fake-model"

    def __init__(self, delay: float = 0.0, fail: Exception | None = None) -> None:
        self.delay = delay
        self.fail = fail
        self.requests: list[VisionRequest] = []

    async def answer(self, request: VisionRequest) -> Answer:
        self.requests.append(request)
        await asyncio.sleep(self.delay)
        if self.fail:
            raise self.fail
        return parse_answer(
            '{"mode": "explain", "steps": [{"say": "That is the spike.", "highlight": [100, 100, 300, 300]}]}'
        )


@pytest.fixture
def fake():
    original = app.state.provider_factory

    def install(provider: FakeProvider) -> TestClient:
        app.state.provider_factory = lambda: provider
        return TestClient(app)

    yield install
    app.state.provider_factory = original


def ask(id_: str = "q1", **extra) -> dict:
    return check({"type": "ask", "id": id_, "question": "What is this?", "image": png_b64(), **extra})


def test_ask_gets_thinking_then_answer(fake) -> None:
    provider = FakeProvider()
    with fake(provider).websocket_connect("/ws") as ws:
        ws.send_json(ask(loop=[[0.1, 0.1], [0.5, 0.1], [0.5, 0.5]]))
        assert check(ws.receive_json()) == {"type": "state", "id": "q1", "state": "thinking"}
        answer = check(ws.receive_json())
    assert answer["type"] == "answer" and answer["mode"] == "explain"
    assert answer["steps"][0]["highlight"] == {"x": 0.1, "y": 0.1, "w": 0.2, "h": 0.2}
    assert provider.requests[0].circled is True
    assert provider.requests[0].image_png.startswith(b"\x89PNG")


def test_pointer_is_passed_on_when_nothing_is_circled(fake) -> None:
    provider = FakeProvider()
    with fake(provider).websocket_connect("/ws") as ws:
        ws.send_json(ask(pointer=[0.25, 0.75]))
        ws.receive_json()
        ws.receive_json()
    assert provider.requests[0].pointer == (0.25, 0.75)
    assert provider.requests[0].circled is False


def test_cancel_stops_the_question(fake) -> None:
    with fake(FakeProvider(delay=5)).websocket_connect("/ws") as ws:
        ws.send_json(ask())
        assert ws.receive_json()["type"] == "state"
        ws.send_json(check({"type": "cancel", "id": "q1"}))
        assert check(ws.receive_json()) == {"type": "cancelled", "id": "q1"}
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}  # no late answer arrived in between


def test_new_question_replaces_the_old_one(fake) -> None:
    provider = FakeProvider(delay=0.3)
    with fake(provider).websocket_connect("/ws") as ws:
        ws.send_json(ask("old"))
        assert ws.receive_json()["id"] == "old"
        ws.send_json(ask("new"))
        replies = [ws.receive_json(), ws.receive_json()]
    assert [r["id"] for r in replies] == ["new", "new"]


def test_model_failure_becomes_a_plain_message(fake) -> None:
    with fake(FakeProvider(fail=httpx.ConnectError("refused"))).websocket_connect("/ws") as ws:
        ws.send_json(ask())
        ws.receive_json()
        error = check(ws.receive_json())
    assert error["type"] == "error" and "Ollama" in error["message"]


def test_bad_image_and_bad_message(fake) -> None:
    with fake(FakeProvider()).websocket_connect("/ws") as ws:
        ws.send_json({"type": "ask", "id": "q", "question": "hi", "image": "not base64!"})
        ws.receive_json()
        assert "screenshot" in check(ws.receive_json())["message"]
        ws.send_json({"type": "ask", "id": "q2", "question": "", "image": png_b64()})
        assert check(ws.receive_json())["type"] == "error"
        ws.send_json({"type": "dance"})
        assert ws.receive_json()["type"] == "error"


def test_friendly_error_for_missing_model() -> None:
    response = httpx.Response(404, request=httpx.Request("POST", "http://x"))
    message = friendly_error(httpx.HTTPStatusError("nf", request=response.request, response=response), "qwen3-vl:4b-instruct")
    assert "ollama pull qwen3-vl:4b-instruct" in message


def test_loop_is_drawn_in_red_and_large_screens_downscaled() -> None:
    png = prepare_screenshot(png_b64(2560, 1440), [(0.2, 0.2), (0.8, 0.2), (0.8, 0.8), (0.2, 0.8)])
    img = Image.open(io.BytesIO(png)).convert("RGB")
    assert img.size == (1280, 720)
    assert img.getpixel((640, int(0.2 * 720))) == LOOP_COLOUR  # top edge of the loop
    assert img.getpixel((640, 360)) == (255, 255, 255)  # inside stays untouched


def test_no_loop_leaves_screenshot_clean() -> None:
    img = Image.open(io.BytesIO(prepare_screenshot(png_b64(), None))).convert("RGB")
    assert set(img.get_flattened_data()) == {(255, 255, 255)}


class FakeTranscriber:
    def __init__(self, text: str) -> None:
        self.text = text
        self.languages: list[str | None] = []

    async def transcribe(self, audio_b64: str, language: str | None = None) -> Heard:
        decode_wav(audio_b64)  # must be a real WAV
        self.languages.append(language)
        return Heard(self.text, (language or "en") if self.text else None)


def wav_b64(seconds: float = 0.5) -> str:
    import wave

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes(b"\x00\x00" * int(16000 * seconds))
    return base64.b64encode(buf.getvalue()).decode()


@pytest.fixture
def heard():
    original = app.state.transcriber

    def install(text: str) -> None:
        app.state.transcriber = FakeTranscriber(text)

    yield install
    app.state.transcriber = original


def test_spoken_question_is_heard_then_answered(fake, heard) -> None:
    heard("What does this button do?")
    provider = FakeProvider()
    with fake(provider).websocket_connect("/ws") as ws:
        ws.send_json(check({"type": "ask", "id": "v", "question": "", "image": png_b64(), "audio": wav_b64()}))
        assert check(ws.receive_json()) == {"type": "heard", "id": "v", "text": "What does this button do?", "language": "en"}
        assert check(ws.receive_json())["state"] == "thinking"
        assert check(ws.receive_json())["type"] == "answer"
    assert provider.requests[0].question == "What does this button do?"


def test_silence_gets_no_answer(fake, heard) -> None:
    heard("")
    provider = FakeProvider()
    with fake(provider).websocket_connect("/ws") as ws:
        ws.send_json({"type": "ask", "id": "v", "question": "", "image": png_b64(), "audio": wav_b64()})
        assert check(ws.receive_json())["text"] == ""
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}
    assert provider.requests == []


def test_spoken_question_keeps_the_context() -> None:
    assert spoken_question('About "E = mc2":', "why squared?") == 'About "E = mc2":\n\nwhy squared?'
    assert spoken_question("", " hello ") == "hello"


def test_wav_is_decoded_to_mono_floats() -> None:
    samples, rate = decode_wav(wav_b64(0.25))
    assert rate == 16000 and len(samples) == 4000 and max(samples) == 0.0
