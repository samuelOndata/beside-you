"""English or French: listening, answering and Halo's own messages follow the user's choice."""

import httpx
from fastapi.testclient import TestClient
from test_ws import FakeProvider, FakeTranscriber, check, png_b64, wav_b64

from halo.language import pick, say, with_answer_language
from halo.main import app, friendly_error


def test_pick_and_say() -> None:
    assert pick("fr-FR") == "fr" and pick("de") == "en" and pick(None) == "en"
    assert say("I can't reach {label}. Are you online?", "fr", label="Claude").startswith(
        "Je n'arrive pas à joindre Claude"
    )
    assert say("I can't reach {label}. Are you online?", "en", label="Claude") == (
        "I can't reach Claude. Are you online?"
    )


def test_answer_language_is_asked_for_in_french_only() -> None:
    assert with_answer_language("What is this?", "fr") == "What is this?\n\n(Answer in French.)"
    assert with_answer_language("What is this?", "en") == "What is this?"
    assert with_answer_language("What is this?", None) == "What is this?"


def test_errors_in_french() -> None:
    err = httpx.ConnectError("down")
    assert friendly_error(err, "m", language="fr").startswith("Je n'arrive pas à joindre Ollama")
    assert friendly_error(err, "m").startswith("I can't reach Ollama")


def test_french_question_is_heard_and_answered_in_french() -> None:
    original = app.state.transcriber, app.state.provider_factory
    listener = FakeTranscriber("Que veut dire ce bouton ?")
    provider = FakeProvider()
    app.state.transcriber, app.state.provider_factory = listener, lambda: provider
    try:
        with TestClient(app).websocket_connect("/ws") as ws:
            ask = {"type": "ask", "id": "f", "question": "", "image": png_b64(), "audio": wav_b64()}
            ws.send_json(check({**ask, "language": "fr"}))
            assert check(ws.receive_json())["language"] == "fr"
            check(ws.receive_json())
            assert check(ws.receive_json())["type"] == "answer"
    finally:
        app.state.transcriber, app.state.provider_factory = original
    assert listener.languages == ["fr"], "speech is listened for in French"
    assert provider.requests[0].question.endswith("(Answer in French.)")
