"""Pick the kind of drawing from the question itself.

Small models answer most questions with the same list of steps. The question says far more
reliably what shape the explanation should take, so it decides, and the model's own choice is
kept only when the question does not say. Teachers pair each kind of question with its own
organizer: "what is" with a web of parts, "why does this fail" with problem, cause and fix,
"how" with a sequence, and so on.
"""

from __future__ import annotations

import re

from halo.reasoning.layout import Plan

# English and French, the languages Halo is used in today. Order matters: the first that fits wins.
_RULES: tuple[tuple[str, str], ...] = (
    (
        "fix",
        (
            r"\b(error|errors|bug|warning|broken|crash\w*|fail\w*|not work\w*|doesn'?t work|won'?t|"
            r"can'?t|wrong|fix|erreur|bug|marche pas|fonctionne pas|probl[eè]me)\b|#\w+[!?]"
        ),
    ),
    (
        "comparison",
        (
            r"\b(difference|differences|differ|compare\w*|versus|vs\.?|better than|"
            r"diff[ée]rence|comparer|ou bien)\b"
        ),
    ),
    (
        "working",
        (
            r"\b(solve|calculate|compute|work out|how much|how many|simplify|derive|derivative|integral|equation|factori[sz]e|"
            r"r[ée]soudre|calcule[rz]?|combien)\b|\d\s*[-+*/×÷^=]\s*\d"
        ),
    ),
    ("timeline", r"\b(history|when did|when was|timeline|origin|histoire|quand)\b"),
    ("cycle", r"\b(cycle|loop|circular|cycle de)\b"),
    ("steps", r"\b(how does|how do|how is|how are|how to|process|works?|steps?|comment)\b"),
    (
        "idea",
        (
            r"\b(what is|what are|what's|whats|what does .* mean|meaning|define|definition|"
            r"who is|who was|qu'?est[- ]ce|c'?est quoi|que veut dire|d[ée]finition)\b"
        ),
    ),
)


def kind_of_question(question: str) -> str | None:
    """The drawing a question asks for, if its words say so."""
    q = question.lower()
    for layout, pattern in _RULES:
        if re.search(pattern, q):
            return layout
    return None


def choose_layout(question: str, plan: Plan) -> None:
    """Set `plan.layout` from the question, when the items can fill that kind of drawing."""
    wanted = kind_of_question(question)
    model = plan.layout
    if plan.formula and wanted in (None, "idea", "steps") and model != "working":
        wanted = "formula"
    if plan.graph and wanted in (None, "idea", "steps", "formula"):
        wanted = "working"
    if wanted is None or wanted == model:
        return
    # Kinds the model chose for a reason the question cannot show are kept.
    if model in ("chart", "cycle", "timeline", "working") and wanted in ("steps", "idea"):
        return
    if wanted == "comparison" and not all(plan.sides):
        return
    if wanted == "timeline" and not any(re.search(r"\d{3,4}", i.text) for i in plan.items):
        return
    if wanted == "idea" and not plan.topic:
        return
    plan.layout = wanted
