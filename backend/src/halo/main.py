"""FastAPI entry point: health check and the WebSocket the desktop app talks to.

One question at a time per connection. A new `ask` or a `cancel` stops the one in flight,
which is how Esc stops everything. Nothing is written to disk: the screenshot and any
recording live only in memory for the length of the answer.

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


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    if settings.whisper_warm_up:
        threading.Thread(target=app.state.transcriber.warm_up, daemon=True).start()
    threading.Thread(target=app.state.speaker.warm_up, daemon=True).start()
    yield


app = FastAPI(title="Halo", version=__version__, lifespan=lifespan)
app.state.provider_factory = default_provider  # tests swap this out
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

    @model_validator(mode="after")
    def _needs_words(self) -> Ask:
        if not self.question.strip() and not self.audio:
            raise ValueError("ask something, by typing or speaking")
        return self


def friendly_error(exc: BaseException, model: str) -> str:
    if isinstance(exc, httpx.ConnectError):
        return "I can't reach Ollama. Is it running? Start the Ollama app and try again."
    if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == 404:
        return f"The model {model} isn't downloaded yet. In a terminal, run: ollama pull {model}"
    if isinstance(exc, httpx.TimeoutException):
        return "The model took too long to answer. Try again, or try a smaller model."
    if isinstance(exc, AnswerParseError):
        return "I got muddled reading the screen. Could you ask again?"
    if isinstance(exc, BadImage):
        return "I couldn't read the screenshot. Please try again."
    if isinstance(exc, VoiceUnavailable):
        return str(exc)
    return f"Something went wrong: {exc}"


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
            heard = await app.state.transcriber.transcribe(ask.audio)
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
            question=question,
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
        await socket.send_json(
            {"type": "error", "id": ask.id, "message": friendly_error(exc, model)}
        )
        return
    await socket.send_json(answer_payload(ask.id, answer))


async def speak(socket: WebSocket, message: dict[str, Any]) -> None:
    """One sentence in Halo's natural voice; `audio` is null when the app should use its own."""
    text = str(message.get("text") or "")
    language = message.get("language")
    audio = await app.state.speaker.say(text, language if isinstance(language, str) else None)
    with contextlib.suppress(RuntimeError, WebSocketDisconnect):
        await socket.send_json({"type": "speech", "id": str(message.get("id", "")), "audio": audio})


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
        aclose = getattr(provider, "aclose", None)
        if aclose:
            await aclose()


def run() -> None:
    import uvicorn

    uvicorn.run("halo.main:app", host=settings.host, port=settings.port, reload=False)


if __name__ == "__main__":
    run()
