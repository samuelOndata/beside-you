"""Default local vision provider, backed by Ollama."""

from collections.abc import AsyncIterator

from beside_you.config import settings
from beside_you.providers.base import VisionRequest


class OllamaVision:
    name = "ollama"

    def __init__(self, url: str = settings.ollama_url, model: str = settings.ollama_model) -> None:
        self.url = url
        self.model = model

    async def stream(self, request: VisionRequest) -> AsyncIterator[str]:
        # TODO(M0): POST {url}/api/chat with the base64 image and stream the response.
        raise NotImplementedError
        yield ""  # pragma: no cover
