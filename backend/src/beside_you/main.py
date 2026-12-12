"""FastAPI entry point: health check and the WebSocket the desktop app talks to."""

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from beside_you import __version__
from beside_you.config import settings

app = FastAPI(title="Beside You", version=__version__)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "version": __version__}


@app.websocket("/ws")
async def ws(socket: WebSocket) -> None:
    await socket.accept()
    try:
        while True:
            message = await socket.receive_json()
            if message.get("type") == "ask":
                # TODO(M1): hand off to reasoning.TeachingPlanner and stream its events.
                await socket.send_json({"type": "answer.delta", "text": "Beside You is not wired up yet."})
                await socket.send_json({"type": "answer.done"})
    except WebSocketDisconnect:
        pass


def run() -> None:
    import uvicorn

    uvicorn.run("beside_you.main:app", host=settings.host, port=settings.port, reload=False)


if __name__ == "__main__":
    run()
