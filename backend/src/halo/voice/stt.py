"""Turn the recording made while the talk key was held into text, with faster-whisper.

The model is loaded once, the first time it is needed (or warmed up at start-up), and runs on
the CPU. Audio stays in memory.
"""

from __future__ import annotations

import asyncio
import base64
import io
import logging
import threading
import wave
from dataclasses import dataclass
from typing import Any

from halo.config import settings
from halo.language import pick

log = logging.getLogger("halo.voice")


class VoiceUnavailable(RuntimeError):
    """faster-whisper is not installed."""


@dataclass
class Heard:
    text: str
    language: str | None


def decode_wav(audio_b64: str) -> tuple[list[float], int]:
    """Read a 16-bit PCM WAV (mono or stereo) into mono floats in -1..1 and its sample rate."""
    raw = base64.b64decode(audio_b64.split(",", 1)[-1], validate=False)
    with wave.open(io.BytesIO(raw), "rb") as wav:
        if wav.getsampwidth() != 2:
            raise ValueError("the recording must be 16-bit PCM")
        channels, rate = wav.getnchannels(), wav.getframerate()
        frames = wav.readframes(wav.getnframes())
    import array

    samples = array.array("h")
    samples.frombytes(frames)
    if channels > 1:
        mono = [sum(samples[i : i + channels]) / channels for i in range(0, len(samples), channels)]
    else:
        mono = list(samples)
    return [s / 32768.0 for s in mono], rate


class Transcriber:
    def __init__(self, model_name: str | None = None) -> None:
        self.model_name = model_name or settings.whisper_model
        self._model: Any = None
        self._lock = threading.Lock()

    def _load(self) -> Any:
        with self._lock:
            if self._model is None:
                try:
                    from faster_whisper import WhisperModel
                except ImportError as exc:
                    raise VoiceUnavailable(
                        "Voice needs faster-whisper. In the backend folder, run: pip install -e .[voice]"
                    ) from exc
                log.info("loading speech model %s", self.model_name)
                self._model = WhisperModel(self.model_name, device="cpu", compute_type="int8")
            return self._model

    def warm_up(self) -> None:
        try:
            self._load()
        except Exception as exc:  # noqa: BLE001 - warming up is best effort
            log.info("speech model not loaded: %s", exc)

    def transcribe_sync(self, audio_b64: str, language: str | None = None) -> Heard:
        """Speech to text. With a `language` ("en", "fr") it listens for that one only."""
        import numpy as np

        samples, rate = decode_wav(audio_b64)
        audio = np.asarray(samples, dtype=np.float32)
        if rate != 16000 and len(audio):
            # Plain linear resampling is fine for speech.
            target = int(len(audio) * 16000 / rate)
            audio = np.interp(np.linspace(0, len(audio) - 1, target), np.arange(len(audio)), audio).astype(np.float32)
        if len(audio) < 16000 * 0.3:
            return Heard("", None)
        model = self._load()
        segments, info = model.transcribe(
            audio,
            beam_size=1,
            vad_filter=True,
            condition_on_previous_text=False,
            language=pick(language) if language else None,
        )
        text = " ".join(s.text.strip() for s in segments).strip()
        return Heard(text, getattr(info, "language", None))

    async def transcribe(self, audio_b64: str, language: str | None = None) -> Heard:
        return await asyncio.to_thread(self.transcribe_sync, audio_b64, language)


transcriber = Transcriber()
