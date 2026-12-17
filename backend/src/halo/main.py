"""FastAPI entry point: health check and the WebSocket the desktop app talks to.

One question at a time per connection. A new `ask` or a `cancel` stops the one in flight,
which is how Esc stops everything. Nothing is written to disk: the screenshot and any
recording live only in memory for the length of the answer.

The answers come from the local model unless the app sends a `provider` message with the
user's own Claude, OpenAI or Gemini key. The key is kept in memory for this connection only.

A question can be typed (`question`) or spoken (`audio`, a WAV recorded while the talk key
was held). Spoken questions are transcribed here first and echoed back as `heard`.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import threading
from collections.abc import AsyncIterator, Callable
from typing import Any, Protocol

import httpx
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field, ValidationError, model_validator

from halo import __version__
from halo.config import settings
from halo.language import say, with_answer_language
from halo.providers.base import VisionRequest
from halo.reasoning.answer import Answer, AnswerParseError, Box
from halo.vision.markup import BadImage, prepare_screenshots
from halo.voice.stt import VoiceUnavailable, transcriber
from halo.voice.tts import speaker

log = logging.getLogger("halo")


class AnswerProvider(Protocol):
    name: str

    async def answer(self, request: VisionRequest) -> Answer: ...


def default_provider() -> AnswerProvider:
    from halo.providers.ollama import OllamaVision

    return OllamaVision()


def cloud_provider(name: str, key: str | None, model: str | None) -> AnswerProvider:
    from halo.providers import make_provider

    return make_provider(name, key, model)  # type: ignore[no-any-return]


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    if settings.whisper_warm_up:
        threading.Thread(target=app.state.transcriber.warm_up, daemon=True).start()
    threading.Thread(target=app.state.speaker.warm_up, daemon=True).start()
    yield


app = FastAPI(title="Halo", version=__version__, lifespan=lifespan)
app.state.provider_factory = default_provider  # tests swap this out
app.state.cloud_factory = cloud_provider
app.state.transcriber = transcriber
app.state.speaker = speaker


class Ask(BaseModel):
    type: str = "ask"
    id: str
    question: str = Field(default="", max_length=4000)
    image: str
    loop: list[tuple[float, float]] | None = None
    pointer: tuple[float, float] | None = None
    audio: str | None = Field(default=None, max_length=8_000_000)  # base64 WAV, about 60 s max
    done: list[str] | None = Field(default=None, max_length=20)  # guiding: steps already done
    language: str | None = Field(default=None, max_length=10)  # "en" or "fr": listen, answer in it

    @model_validator(mode="after")
    def _needs_words(self) -> Ask:
        if not self.question.strip() and not self.audio:
            raise ValueError("ask something, by typing or speaking")
        return self


class UseProvider(BaseModel):
    """Which model answers from now on: "ollama" (local, free) or a cloud one with a key."""

    type: str = "provider"
    name: str = Field(max_length=20)
    key: str | None = Field(default=None, max_length=400)
    model: str | None = Field(default=None, max_length=100)
    check: bool = False  # also try the key once, so settings can say whether it works
    language: str | None = Field(default=None, max_length=10)  # for the message if it fails


def cloud_error(exc: httpx.HTTPStatusError, label: str, language: str | None = "en") -> str | None:
    code = exc.response.status_code
    if code in (401, 403):
        return say(
            "{label} didn't accept your API key. Check it in Halo's settings, or switch back to the free local model.",
            language,
            label=label,
        )
    if code == 402 or code == 429:
        return say(
            "{label} says the key has no credit left or is being used too fast. Wait a moment, or switch back to the free local model.",
            language,
            label=label,
        )
    if code == 404:
        return say(
            "{label} doesn't know that model. Clear the model name in settings to use the default.",
            language,
            label=label,
        )
    if code >= 500:
        return say(
            "{label} is having trouble right now. Try again in a moment.", language, label=label
        )
    return None


def friendly_error(
    exc: BaseException, model: str, label: str | None = None, language: str | None = "en"
) -> str:
    if label and isinstance(exc, httpx.HTTPStatusError):
        message = cloud_error(exc, label, language)
        if message:
            return message
    if label and isinstance(exc, httpx.ConnectError):
        return say("I can't reach {label}. Are you online?", language, label=label)
    if isinstance(exc, httpx.ConnectError):
        return say(
            "I can't reach Ollama. Is it running? Start the Ollama app and try again.", language
        )
    if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == 404:
        return say(
            "The model {model} isn't downloaded yet. In a terminal, run: ollama pull {model}",
            language,
            model=model,
        )
    if isinstance(exc, httpx.TimeoutException):
        return say(
            "The model took too long to answer. Try again, or try a smaller model.", language
        )
    if isinstance(exc, AnswerParseError):
        return say("I got muddled reading the screen. Could you ask again?", language)
    if isinstance(exc, BadImage):
        return say("I couldn't read the screenshot. Please try again.", language)
    if isinstance(exc, VoiceUnavailable):
        return str(exc)
    return say("Something went wrong: {error}", language, error=exc)


def answer_payload(ask_id: str, answer: Answer) -> dict[str, Any]:
    return {
        "type": "answer",
        "id": ask_id,
        "mode": answer.mode,
        "title": answer.title,
        "steps": [step.model_dump(exclude_none=True) for step in answer.steps],
    }


def spoken_question(context: str, heard: str) -> str:
    """Join what was said with any context the app sent along (e.g. selected text)."""
    context, heard = context.strip(), heard.strip()
    return f"{context}\n\n{heard}" if context else heard


async def handle_ask(socket: WebSocket, ask: Ask, provider: AnswerProvider) -> None:
    try:
        question = ask.question.strip()
        if ask.audio:
            heard = await app.state.transcriber.transcribe(ask.audio, ask.language)
            await socket.send_json(
                {"type": "heard", "id": ask.id, "text": heard.text, "language": heard.language}
            )
            if not heard.text:
                return  # nothing was said: the app asks the user to type instead
            question = spoken_question(question, heard.text)
        await socket.send_json({"type": "state", "id": ask.id, "state": "thinking"})
        png, clean = await asyncio.to_thread(prepare_screenshots, ask.image, ask.loop)
        request = VisionRequest(
            image_png=png,
            clean_png=clean,
            question=with_answer_language(question, ask.language),
            circled=bool(ask.loop),
            pointer=ask.pointer,
            focus=Box.around(ask.loop) if ask.loop else None,
            done=[d[:400] for d in ask.done] if ask.done is not None else None,
        )
        answer = await provider.answer(request)
    except asyncio.CancelledError:
        raise
    except Exception as exc:  # noqa: BLE001 - every failure becomes a friendly message
        log.warning("ask %s failed: %r", ask.id, exc)
        model = getattr(provider, "model", settings.ollama_model)
        message = friendly_error(exc, model, getattr(provider, "label", None), ask.language)
        await socket.send_json({"type": "error", "id": ask.id, "message": message})
        return
    await socket.send_json(answer_payload(ask.id, answer))


async def speak(socket: WebSocket, message: dict[str, Any]) -> None:
    """One sentence in Halo's natural voice; `audio` is null when the app should use its own."""
    text = str(message.get("text") or "")
    language = message.get("language")
    audio = await app.state.speaker.say(text, language if isinstance(language, str) else None)
    with contextlib.suppress(RuntimeError, WebSocketDisconnect):
        await socket.send_json({"type": "speech", "id": str(message.get("id", "")), "audio": audio})


async def switch_provider(
    socket: WebSocket, message: dict[str, Any], current: AnswerProvider
) -> AnswerProvider:
    """Answer `provider`: build the new one, say whether it works, and keep the old on failure."""
    try:
        use = UseProvider.model_validate(message)
        factory: Callable[..., AnswerProvider] = app.state.cloud_factory
        provider = factory(use.name, use.key, use.model)
    except (ValidationError, ValueError) as exc:
        text = exc.errors()[0]["msg"] if isinstance(exc, ValidationError) else str(exc)
        await socket.send_json(
            {"type": "provider", "name": message.get("name", ""), "ok": False, "message": text}
        )
        return current
    reply: dict[str, Any] = {"type": "provider", "name": use.name, "ok": True}
    model = getattr(provider, "model", None)
    if model:
        reply["model"] = model
    check = getattr(provider, "check", None)
    if use.check and check:
        try:
            await check()
        except Exception as exc:  # noqa: BLE001 - shown in settings
            log.info("provider check for %s failed: %s", use.name, type(exc).__name__)
            reply["ok"] = False
            reply["message"] = friendly_error(
                exc, model or "", getattr(provider, "label", None), use.language
            )
    if not reply["ok"]:
        await close_provider(provider)
        await socket.send_json(reply)
        return current
    await close_provider(current)
    await socket.send_json(reply)
    return provider


async def close_provider(provider: AnswerProvider) -> None:
    aclose = getattr(provider, "aclose", None)
    if aclose:
        await aclose()


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "version": __version__}


@app.websocket("/ws")
async def ws(socket: WebSocket) -> None:
    await socket.accept()
    factory: Callable[[], AnswerProvider] = app.state.provider_factory
    provider = factory()
    current: asyncio.Task[None] | None = None

    async def stop_current() -> None:
        nonlocal current
        if current and not current.done():
            current.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await current
        current = None

    try:
        while True:
            message = await socket.receive_json()
            kind = message.get("type") if isinstance(message, dict) else None
            if kind == "ask":
                await stop_current()
                try:
                    ask = Ask.model_validate(message)
                except ValidationError as exc:
                    await socket.send_json(
                        {
                            "type": "error",
                            "id": message.get("id", ""),
                            "message": f"Bad question: {exc.errors()[0]['msg']}",
                        }
                    )
                    continue
                current = asyncio.create_task(handle_ask(socket, ask, provider))
            elif kind == "speak":
                # Not tied to a question: sentences are said while the next answer is worked out.
                asyncio.create_task(speak(socket, message))
            elif kind == "provider":
                await stop_current()
                provider = await switch_provider(socket, message, provider)
            elif kind == "cancel":
                await stop_current()
                await socket.send_json({"type": "cancelled", "id": message.get("id", "")})
            elif kind == "ping":
                await socket.send_json({"type": "pong"})
            else:
                await socket.send_json(
                    {"type": "error", "id": "", "message": f"Unknown message type {kind!r}"}
                )
    except WebSocketDisconnect:
        pass
    finally:
        await stop_current()
        await close_provider(provider)


def run() -> None:
    import uvicorn

    uvicorn.run("halo.main:app", host=settings.host, port=settings.port, reload=False)


if __name__ == "__main__":
    run()
