"""Teaching planner: decides what to say, point at and write down."""

from collections.abc import AsyncIterator
from typing import Any


class TeachingPlanner:
    async def answer(self, session_id: str, question: str, image_png: bytes) -> AsyncIterator[dict[str, Any]]:
        """Yield protocol events (answer.delta, callout, note, answer.done)."""
        # TODO(M1): call vision, build the prompt, parse the model output into events.
        raise NotImplementedError
        yield {}  # pragma: no cover
