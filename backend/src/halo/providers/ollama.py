"""Default local vision provider, backed by Ollama (https://ollama.com)."""

from __future__ import annotations

import base64
import json
from collections.abc import AsyncIterator
from typing import Any

import httpx

from halo.config import settings
from halo.providers.base import VisionRequest
from halo.reasoning.answer import (
    NEXT_STEP_SCHEMA,
    Answer,
    Step,
    parse_answer,
    schema_for,
    web_search_words,
)
from halo.reasoning.prompt import STUCK, SYSTEM_PROMPT, is_repeat, next_step_prompt, user_prompt
from halo.vision.web_images import find_picture


class OllamaVision:
    name = "ollama"

    def __init__(
        self,
        url: str = settings.ollama_url,
        model: str = settings.ollama_model,
        timeout: float = 600.0,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.url = url.rstrip("/")
        self.model = model
        self._client = client or httpx.AsyncClient(timeout=timeout)

    def build_payload(self, request: VisionRequest, stream: bool) -> dict[str, Any]:
        image_b64 = base64.b64encode(request.image_png).decode("ascii")
        messages: list[dict[str, Any]] = [{"role": "system", "content": SYSTEM_PROMPT}]
        messages.extend(request.context)
        messages.append(
            {
                "role": "user",
                "content": next_step_prompt(request.question, request.done)
                if request.done is not None
                else user_prompt(request.question, request.circled, request.pointer),
                "images": [image_b64],
            }
        )
        return {
            "model": self.model,
            "messages": messages,
            "stream": stream,
            "think": False,
            "format": NEXT_STEP_SCHEMA
            if request.done is not None
            else schema_for(request.question),
            "options": {"temperature": 0, "num_ctx": 4096},
            "keep_alive": "10m",
        }

    async def stream(self, request: VisionRequest) -> AsyncIterator[str]:
        """Yield the model's raw output as it arrives."""
        payload = self.build_payload(request, stream=True)
        async with self._client.stream("POST", f"{self.url}/api/chat", json=payload) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line.strip():
                    continue
                chunk = json.loads(line)
                if "error" in chunk:
                    raise RuntimeError(f"Ollama error: {chunk['error']}")
                text = chunk.get("message", {}).get("content", "")
                if text:
                    yield text
                if chunk.get("done"):
                    break

    async def complete(self, request: VisionRequest) -> str:
        """Return the model's whole raw output in one go."""
        response = await self._client.post(
            f"{self.url}/api/chat", json=self.build_payload(request, stream=False)
        )
        response.raise_for_status()
        body = response.json()
        if "error" in body:
            raise RuntimeError(f"Ollama error: {body['error']}")
        return str(body.get("message", {}).get("content", ""))

    async def answer(self, request: VisionRequest) -> Answer:
        raw = await self.complete(request)
        if request.done:
            answer = parse_answer(raw)
            if answer.mode == "guide" and is_repeat(answer.steps[0].say, request.done):
                return Answer(mode="guide", steps=[Step(say=STUCK)])
            return answer
        # A picture from the web, unless the user circled part of their own screen.
        words = "" if request.focus or not settings.web_pictures else web_search_words(raw)
        web = await find_picture(self._client, words) if words else None
        return parse_answer(
            raw,
            request.clean_png or request.image_png,
            request.focus,
            question=request.question,
            web_picture=web,
        )

    async def aclose(self) -> None:
        await self._client.aclose()
