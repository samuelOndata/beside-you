"""Runtime settings. Override with env vars, e.g. HALO_PORT=9000."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="HALO_")

    host: str = "127.0.0.1"
    port: int = 8765
    vision_provider: str = "ollama"
    ollama_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen3-vl:4b-instruct"
    # faster-whisper model for spoken questions: tiny, base, small... "base" is quick on a laptop CPU.
    whisper_model: str = "base"
    # Load the speech model at start-up so the first spoken question is not slow.
    whisper_warm_up: bool = True
    # Look up a photo or diagram on Wikimedia Commons for a lesson. Only 2 to 4 search words
    # leave the computer, never the screenshot or the question. HALO_WEB_PICTURES=false to stop.
    web_pictures: bool = True
    # Read lessons aloud with Kokoro, a natural voice that runs on this computer. Its voice files
    # (about 115 MB) are downloaded once into `voice_folder`. False uses the system voice.
    natural_voice: bool = True
    voice_folder: str = "~/.cache/halo/kokoro"


settings = Settings()
