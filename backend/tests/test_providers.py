"""Bring-your-own-key providers: Claude, OpenAI and Gemini, and switching between them."""

import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient
from test_ws import FakeProvider, ask, check

from halo.main import app, friendly_error
from halo.providers import make_provider
from halo.providers.base import VisionRequest
from halo.providers.cloud import ClaudeVision, GeminiVision, OpenAIVision
from halo.providers.ollama import OllamaVision

ANSWER = '{"mode": "guide", "steps": [{"say": "Click Save.", "target": [10, 10, 100, 60]}]}'
REPLIES = {
    "claude": {"content": [{"type": "text", "text": ANSWER}]},
    "openai": {"choices": [{"message": {"content": ANSWER}}]},
    "gemini": {"candidates": [{"content": {"parts": [{"text": ANSWER}]}}]},
}
KEY = "sk-test-not-a-real-key"


def request() -> VisionRequest:
    return VisionRequest(
        image_png=b"\x89PNG fake",
        question="How do I save?",
        context=[{"role": "user", "content": "earlier"}, {"role": "assistant", "content": "{}"}],
    )


def recording(reply: dict, status: int = 200) -> tuple[httpx.AsyncClient, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def handle(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return httpx.Response(status, json=reply)

    return httpx.AsyncClient(transport=httpx.MockTransport(handle)), seen


@pytest.mark.parametrize("cls", [ClaudeVision, OpenAIVision, GeminiVision])
def test_cloud_provider_asks_the_same_question_and_reads_the_answer(cls) -> None:
    client, seen = recording(REPLIES[cls.name])
    provider = cls(KEY, client=client)
    answer = asyncio.run(provider.answer(request()))
    assert answer.mode == "guide" and answer.steps[0].say == "Click Save."

    sent = seen[0]
    body = json.loads(sent.content)
    text = json.dumps(body)
    assert "You are Halo" in text, "same system prompt as the local model"
    assert "How do I save?" in text and "earlier" in text
    assert "iVBORyBmYWtl" in text, "the screenshot goes along"
    assert KEY not in str(sent.url), "the key never goes in a URL"
    assert KEY in " ".join(sent.headers.values())
    assert provider.model == cls.default_model and KEY not in repr(provider)


def test_gemini_turns_assistant_into_model_role() -> None:
    _, body, _ = GeminiVision(KEY).to_api(request())
    assert [c["role"] for c in body["contents"]] == ["user", "model", "user"]


def test_model_can_be_chosen() -> None:
    assert OpenAIVision(KEY, "my-model").model == "my-model"
    url, _, _ = GeminiVision(KEY, "gemini-other").to_api(request())
    assert "gemini-other:generateContent" in url


def test_make_provider() -> None:
    assert isinstance(make_provider("ollama"), OllamaVision)
    assert isinstance(make_provider("claude", KEY), ClaudeVision)
    with pytest.raises(ValueError):
        make_provider("claude", "  ")
    with pytest.raises(ValueError):
        make_provider("nope", KEY)


def test_refused_key_becomes_a_plain_message() -> None:
    client, _ = recording({"error": "nope"}, status=401)
    provider = OpenAIVision(KEY, client=client)
    with pytest.raises(httpx.HTTPStatusError) as err:
        asyncio.run(provider.check())
    message = friendly_error(err.value, provider.model, provider.label)
    assert "OpenAI didn't accept your API key" in message
    assert KEY not in message


class FakeCloud(FakeProvider):
    label = "Fake cloud"

    def __init__(self, works: bool = True) -> None:
        super().__init__()
        self.works = works
        self.closed = False

    async def check(self) -> None:
        if not self.works:
            response = httpx.Response(401, request=httpx.Request("GET", "https://example.test"))
            raise httpx.HTTPStatusError("refused", request=response.request, response=response)

    async def aclose(self) -> None:
        self.closed = True


@pytest.fixture
def cloud():
    original_local, original_cloud = app.state.provider_factory, app.state.cloud_factory
    made: list[tuple[str, str | None, str | None, FakeCloud]] = []

    def install(works: bool = True) -> TestClient:
        app.state.provider_factory = lambda: FakeProvider()

        def factory(name, key, model):
            if name not in ("ollama", "claude"):
                raise ValueError(f"Unknown provider {name!r}")
            provider = FakeCloud(works)
            made.append((name, key, model, provider))
            return provider

        app.state.cloud_factory = factory
        return TestClient(app)

    yield install, made
    app.state.provider_factory, app.state.cloud_factory = original_local, original_cloud


def test_switching_provider_answers_with_the_new_one(cloud) -> None:
    install, made = cloud
    with install().websocket_connect("/ws") as ws:
        ws.send_json(
            check({"type": "provider", "name": "claude", "key": KEY, "model": None, "check": True})
        )
        reply = check(ws.receive_json())
        assert reply == {"type": "provider", "name": "claude", "ok": True, "model": "fake-model"}
        ws.send_json(ask())
        assert check(ws.receive_json())["type"] == "state"
        assert check(ws.receive_json())["type"] == "answer"
    assert made[0][:2] == ("claude", KEY)
    assert len(made[0][3].requests) == 1, "the cloud provider answered"


def test_refused_key_keeps_the_old_provider(cloud) -> None:
    install, made = cloud
    with install(works=False).websocket_connect("/ws") as ws:
        ws.send_json({"type": "provider", "name": "claude", "key": KEY, "check": True})
        reply = check(ws.receive_json())
        assert reply["ok"] is False and "didn't accept your API key" in reply["message"]
        assert made[0][3].closed
        ws.send_json({"type": "provider", "name": "nope", "key": KEY})
        assert check(ws.receive_json())["ok"] is False
        ws.send_json(ask())
        check(ws.receive_json())
        assert check(ws.receive_json())["type"] == "answer"
    assert not made[0][3].requests, "the refused provider was never asked"
