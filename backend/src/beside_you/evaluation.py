"""Scoring for the grounding eval in evals/grounding.

A case passes "mode" when the model picks the expected mode.

A case passes "pointing" when:
- guide:      the FIRST target (the next thing to click) lands on the right element;
- explain:    ANY highlight lands on the right element;
- whiteboard: nothing on screen to point at, so it passes when the model answers with a
              drawing (mode whiteboard and at least one shape).

"Lands on" means the centre of the predicted box is inside the expected box (with a small
margin of 1.5% of the screen), or the two boxes overlap with IoU >= 0.5.
"""

from __future__ import annotations

from dataclasses import dataclass

from beside_you.reasoning.answer import Answer, Box

CENTER_MARGIN = 0.015
IOU_PASS = 0.5


def lands_on(predicted: Box, expected: Box) -> bool:
    return expected.contains(predicted.center, CENTER_MARGIN) or predicted.iou(expected) >= IOU_PASS


@dataclass
class CaseScore:
    mode_ok: bool
    pointing_ok: bool
    predicted_box: Box | None


def score_case(answer: Answer | None, expected_mode: str, expected_box: Box | None) -> CaseScore:
    if answer is None:
        return CaseScore(False, False, None)
    mode_ok = answer.mode == expected_mode

    if expected_box is None:  # whiteboard case
        drew = answer.mode == "whiteboard" and any(step.draw for step in answer.steps)
        return CaseScore(mode_ok, drew, None)

    if expected_mode == "guide":
        candidates = [answer.first_box] if answer.first_box else []
    else:
        candidates = [s.box for s in answer.steps if s.box is not None]
    hit = next((b for b in candidates if lands_on(b, expected_box)), None)
    shown = hit or (candidates[0] if candidates else None)
    return CaseScore(mode_ok, hit is not None, shown)
