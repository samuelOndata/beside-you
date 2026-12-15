# Development image for the Halo backend.
# The desktop app stays native: it needs your screen, hotkeys and microphone.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Install dependencies first so code changes don't bust the cache.
COPY pyproject.toml README.md ./
COPY src ./src
RUN pip install -e ".[dev]"

COPY tests ./tests

# Listen on all interfaces inside the container; compose publishes it to 127.0.0.1 only.
ENV HALO_HOST=0.0.0.0 \
    HALO_PORT=8765

EXPOSE 8765
CMD ["uvicorn", "halo.main:app", "--host", "0.0.0.0", "--port", "8765"]
