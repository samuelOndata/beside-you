"""A natural teaching voice, with Kokoro (https://github.com/thewh1teagle/kokoro-onnx), on this
computer. The two voice files (about 115 MB) are downloaded once, the first time they are
needed. When Kokoro is not installed or the files cannot be had, `say` gives None and the app
reads aloud with the operating system's voice instead.
"""

from __future__ import annotations

import asyncio
import base64
import io
import logging
import threading
import wave
from pathlib import Path
from typing import Any

import httpx

from halo.config import settings

log = logging.getLogger("halo.voice")

RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
FILES = ("kokoro-v1.0.int8.onnx", "voices-v1.0.bin")
# A warm voice per language, and the language code the voice expects.
VOICES = {
    "en": ("af_heart", "en-us"),
    "fr": ("ff_siwis", "fr-fr"),
    "es": ("ef_dora", "es"),
    "it": ("if_sara", "it"),
    "pt": ("pf_dora", "pt-br"),
}


def to_wav(samples: Any, rate: int) -> bytes:
    """Floats in -1..1 as a 16-bit mono WAV."""
    import numpy as np

    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2").tobytes()
    out = io.BytesIO()
    with wave.open(out, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes(pcm)
    return out.getvalue()


class Speaker:
    def __init__(self, folder: Path | None = None) -> None:
        self.folder = folder or Path(settings.voice_folder).expanduser()
        self._model: Any = None
        self._failed = False
        self._lock = threading.Lock()
        self._cache: dict[tuple[str, str], bytes] = {}
        self._turn: asyncio.Lock | None = None  # one sentence at a time, in the order asked

    def _fetch(self) -> None:
        """Download the voice files once, each to a temporary name first."""
        self.folder.mkdir(parents=True, exist_ok=True)
        for name in FILES:
            path = self.folder / name
            if path.exists():
                continue
            log.info("downloading the voice file %s", name)
            part = path.with_suffix(".part")
            with httpx.stream("GET", RELEASE + name, follow_redirects=True, timeout=60) as response:
                response.raise_for_status()
                with part.open("wb") as file:
                    for chunk in response.iter_bytes():
                        file.write(chunk)
            part.replace(path)

    def _load(self) -> Any:
        with self._lock:
            if self._model is None and not self._failed:
                try:
                    from kokoro_onnx import Kokoro

                    self._fetch()
                    self._model = Kokoro(str(self.folder / FILES[0]), str(self.folder / FILES[1]))
                except Exception as exc:  # noqa: BLE001 - no natural voice: the app falls back
                    log.warning("natural voice unavailable: %r", exc)
                    self._failed = True
            return self._model

    def warm_up(self) -> None:
        if settings.natural_voice:
            self._load()

    def _say(self, text: str, language: str) -> bytes | None:
        key = (text, language)
        if key in self._cache:
            return self._cache[key]
        model = self._load()
        if model is None:
            return None
        voice, lang = VOICES.get(language, VOICES["en"])
        samples, rate = model.create(text, voice=voice, speed=0.95, lang=lang)
        wav = to_wav(samples, rate)
        if len(self._cache) > 64:
            self._cache.clear()
        self._cache[key] = wav
        return wav

    async def say(self, text: str, language: str | None) -> str | None:
        """One sentence as a base64 WAV, or None to let the app use its own voice."""
        text = " ".join(text.split())[:600]
        if not settings.natural_voice or not text:
            return None
        lang = (language or "en").lower().split("-")[0]
        lang = lang if lang in VOICES else "en"
        self._turn = self._turn or asyncio.Lock()
        try:
            async with self._turn:
                wav = await asyncio.to_thread(self._say, text, lang)
        except Exception as exc:  # noqa: BLE001
            log.warning("could not say %r: %r", text[:40], exc)
            return None
        return base64.b64encode(wav).decode("ascii") if wav else None


speaker = Speaker()
