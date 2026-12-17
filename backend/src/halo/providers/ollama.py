"""Default local vision provider, backed by Ollama (https://ollama.com)."""

from __future__ import annotations

import base64
import json
from collections.abc import AsyncIterator
from typing import Any

import httpx

from halo.config import settings
from halo.providers.base import VisionRequest
from halo.reasoning.answer import RAW_ANSWER_SCHEMA, Answer, parse_answer
from halo.reasoning.prompt import SYSTEM_PROMPT, user_prompt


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
                "content": user_prompt(request.question, request.circled, request.pointer),
                "images": [image_b64],
            }
        )
        return {
            "model": self.model,
            "messages": messages,
            "stream": stream,
            "think": False,
            "format": RAW_ANSWER_SCHEMA,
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
        return parse_answer(
            await self.complete(request), request.clean_png or request.image_png, request.focus
        )

    async def aclose(self) -> None:
        await self._client.aclose()
