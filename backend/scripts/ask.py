"""Ask the running backend a question about a screenshot, the way the desktop app does.

    python scripts/ask.py screenshot.png "What happened here?" --loop 0.5,0.1 0.6,0.1 0.6,0.5 0.5,0.5

Handy for checking the backend and the model without the desktop app. Needs the backend
running on 127.0.0.1:8765 (the desktop app starts it, or run `beside-you-backend`).
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import time
import uuid
from pathlib import Path

import websockets


async def ask(image: Path, question: str, loop: list[tuple[float, float]] | None, url: str) -> dict:
    message = {
        "type": "ask",
        "id": str(uuid.uuid4()),
        "question": question,
        "image": base64.b64encode(image.read_bytes()).decode(),
        "loop": loop,
    }
    async with websockets.connect(url, max_size=None) as ws:
        await ws.send(json.dumps(message))
        while True:
            reply = json.loads(await ws.recv())
            print(f"  <- {reply['type']}")
            if reply["type"] in ("answer", "error"):
                return reply


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("image", type=Path)
    parser.add_argument("question")
    parser.add_argument("--loop", nargs="*", help="points as x,y fractions")
    parser.add_argument("--url", default="ws://127.0.0.1:8765/ws")
    args = parser.parse_args()
    loop = [tuple(float(v) for v in p.split(",")) for p in args.loop] if args.loop else None
    started = time.perf_counter()
    reply = asyncio.run(ask(args.image, args.question, loop, args.url))  # type: ignore[arg-type]
    print(json.dumps(reply, indent=2))
    print(f"{time.perf_counter() - started:.1f} s")


if __name__ == "__main__":
    main()
