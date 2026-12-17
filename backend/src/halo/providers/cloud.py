"""Optional cloud providers: Claude, OpenAI and Gemini, with the user's own API key.

They ask the very same question as the local model: each one builds the Ollama request
(prompt, earlier turns, screenshot) and only translates it to its own API, so the answer is
read, checked and drawn the same way whichever model wrote it.

The key comes from the desktop app, which keeps it in the OS keychain. It lives in memory
here, is sent only to that provider over HTTPS, and is never logged or written to disk.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

import httpx

from halo.providers.base import VisionRequest
from halo.providers.ollama import OllamaVision

MAX_TOKENS = 4096


class CloudVision(OllamaVision):
    """Shared by the cloud providers. Subclasses turn the Ollama request into their own."""

    name = "cloud"
    label = "Cloud"
    default_model = ""

    def __init__(
        self,
        key: str,
        model: str | None = None,
        timeout: float = 120.0,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        if not key.strip():
            raise ValueError(f"{self.label} needs an API key")
        super().__init__(model=model or self.default_model, timeout=timeout, client=client)
        self.key = key.strip()

    def __repr__(self) -> str:  # never show the key
        return f"{type(self).__name__}(model={self.model!r})"

    # The parts of the Ollama request that every API needs.
    def _parts(self, request: VisionRequest) -> tuple[str, list[dict[str, Any]], dict[str, Any]]:
        payload = self.build_payload(request, stream=False)
        messages = payload["messages"]
        system = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
        turns = [m for m in messages if m["role"] != "system"]
        return system, turns, payload.get("format") or {}

    def to_api(self, request: VisionRequest) -> tuple[str, dict[str, Any], dict[str, str]]:
        """URL, JSON body and headers of one request."""
        raise NotImplementedError

    def read_reply(self, body: dict[str, Any]) -> str:
        raise NotImplementedError

    def check_request(self) -> tuple[str, dict[str, str]]:
        """A free call that only says whether the key works (listing the models)."""
        raise NotImplementedError

    async def complete(self, request: VisionRequest) -> str:
        url, body, headers = self.to_api(request)
        response = await self._client.post(url, json=body, headers=headers)
        response.raise_for_status()
        return self.read_reply(response.json())

    async def stream(self, request: VisionRequest) -> AsyncIterator[str]:
        yield await self.complete(request)

    async def check(self) -> None:
        """Raise httpx.HTTPStatusError when the key is refused."""
        url, headers = self.check_request()
        response = await self._client.get(url, headers=headers)
        response.raise_for_status()


class ClaudeVision(CloudVision):
    name = "claude"
    label = "Claude"
    default_model = "claude-sonnet-5-5"
    url = "https://api.anthropic.com/v1"

    def _headers(self) -> dict[str, str]:
        return {"x-api-key": self.key, "anthropic-version": "2023-06-01"}

    def to_api(self, request: VisionRequest) -> tuple[str, dict[str, Any], dict[str, str]]:
        system, turns, _ = self._parts(request)
        messages = []
        for turn in turns:
            content: list[dict[str, Any]] = [
                {
                    "type": "image",
                    "source": {"type": "base64", "media_type": "image/png", "data": img},
                }
                for img in turn.get("images", [])
            ]
            content.append({"type": "text", "text": turn["content"]})
            messages.append({"role": turn["role"], "content": content})
        body = {
            "model": self.model,
            "max_tokens": MAX_TOKENS,
            "system": system,
            "messages": messages,
        }
        return f"{self.url}/messages", body, self._headers()

    def read_reply(self, body: dict[str, Any]) -> str:
        return "".join(
            b.get("text", "") for b in body.get("content", []) if b.get("type") == "text"
        )

    def check_request(self) -> tuple[str, dict[str, str]]:
        return f"{self.url}/models?limit=1", self._headers()


class OpenAIVision(CloudVision):
    name = "openai"
    label = "OpenAI"
    default_model = "gpt-6.2-astra"
    url = "https://api.openai.com/v1"

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.key}"}

    def to_api(self, request: VisionRequest) -> tuple[str, dict[str, Any], dict[str, str]]:
        system, turns, _ = self._parts(request)
        messages: list[dict[str, Any]] = [{"role": "system", "content": system}]
        for turn in turns:
            content: list[dict[str, Any]] = [{"type": "text", "text": turn["content"]}]
            content += [
                {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{img}"}}
                for img in turn.get("images", [])
            ]
            messages.append({"role": turn["role"], "content": content})
        body = {
            "model": self.model,
            "messages": messages,
            "response_format": {"type": "json_object"},  # the system prompt asks for JSON
        }
        return f"{self.url}/chat/completions", body, self._headers()

    def read_reply(self, body: dict[str, Any]) -> str:
        choices = body.get("choices") or [{}]
        return str(choices[0].get("message", {}).get("content") or "")

    def check_request(self) -> tuple[str, dict[str, str]]:
        return f"{self.url}/models", self._headers()


class GeminiVision(CloudVision):
    name = "gemini"
    label = "Gemini"
    default_model = "gemini-3.6-flash"
    url = "https://generativelanguage.googleapis.com/v1beta"

    def _headers(self) -> dict[str, str]:
        return {"x-goog-api-key": self.key}  # in a header, so it never shows up in a URL

    def to_api(self, request: VisionRequest) -> tuple[str, dict[str, Any], dict[str, str]]:
        system, turns, _ = self._parts(request)
        contents = []
        for turn in turns:
            parts: list[dict[str, Any]] = [
                {"inline_data": {"mime_type": "image/png", "data": img}}
                for img in turn.get("images", [])
            ]
            parts.append({"text": turn["content"]})
            contents.append(
                {"role": "model" if turn["role"] == "assistant" else "user", "parts": parts}
            )
        body = {
            "system_instruction": {"parts": [{"text": system}]},
            "contents": contents,
            "generationConfig": {
                "responseMimeType": "application/json",
                "maxOutputTokens": MAX_TOKENS,
            },
        }
        return f"{self.url}/models/{self.model}:generateContent", body, self._headers()

    def read_reply(self, body: dict[str, Any]) -> str:
        candidates = body.get("candidates") or [{}]
        parts = candidates[0].get("content", {}).get("parts", [])
        return "".join(p.get("text", "") for p in parts)

    def check_request(self) -> tuple[str, dict[str, str]]:
        return f"{self.url}/models?pageSize=1", self._headers()


CLOUD_PROVIDERS: dict[str, type[CloudVision]] = {
    cls.name: cls for cls in (ClaudeVision, OpenAIVision, GeminiVision)
}
