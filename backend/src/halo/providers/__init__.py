"""Model provider adapters."""

from halo.providers.base import SpeechToText, TextToSpeech, VisionProvider, VisionRequest

LOCAL = "ollama"


def make_provider(name: str = LOCAL, key: str | None = None, model: str | None = None):
    """The local model, or a cloud one with the user's own key. Raises ValueError if unknown."""
    if name == LOCAL:
        from halo.providers.ollama import OllamaVision

        return OllamaVision()
    from halo.providers.cloud import CLOUD_PROVIDERS

    if name not in CLOUD_PROVIDERS:
        raise ValueError(f"Unknown provider {name!r}")
    return CLOUD_PROVIDERS[name](key or "", model or None)


__all__ = [
    "LOCAL",
    "SpeechToText",
    "TextToSpeech",
    "VisionProvider",
    "VisionRequest",
    "make_provider",
]
