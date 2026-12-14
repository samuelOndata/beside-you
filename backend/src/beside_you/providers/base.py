"""Provider interfaces. Concrete adapters live next to this file."""

from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Protocol


@dataclass
class VisionRequest:
    image_png: bytes
    question: str
    context: list[dict[str, str]] = field(default_factory=list)  # earlier turns
    circled: bool = False  # the user drew a loop on the screenshot
    pointer: tuple[float, float] | None = None  # mouse pointer, fractions of the screenshot


class VisionProvider(Protocol):
    name: str

    def stream(self, request: VisionRequest) -> AsyncIterator[str]:
        """Yield the model's raw output as it arrives."""
        ...


class SpeechToText(Protocol):
    async def transcribe(self, audio_wav: bytes) -> str: ...


class TextToSpeech(Protocol):
    def synthesize(self, text: str) -> AsyncIterator[bytes]:
        """Yield audio chunks for one sentence."""
        ...
