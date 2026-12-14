"""Runtime settings. Override with env vars, e.g. BESIDE_YOU_PORT=9000."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="BESIDE_YOU_")

    host: str = "127.0.0.1"
    port: int = 8765
    vision_provider: str = "ollama"
    ollama_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen3-vl:4b-instruct"
    # faster-whisper model for spoken questions: tiny, base, small... "base" is quick on a laptop CPU.
    whisper_model: str = "base"
    # Load the speech model at start-up so the first spoken question is not slow.
    whisper_warm_up: bool = True


settings = Settings()
