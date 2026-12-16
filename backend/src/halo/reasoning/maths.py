"""Models like to write maths as LaTeX. The whiteboard writes it the way a hand would."""

from __future__ import annotations

import re

_SIGNS = {
    "pm": "±", "times": "×", "cdot": "·", "div": "÷", "leq": "≤", "le": "≤", "geq": "≥", "ge": "≥",
    "neq": "≠", "ne": "≠", "approx": "≈", "infty": "∞", "to": "→", "rightarrow": "→", "sum": "Σ",
    "int": "∫", "pi": "π", "alpha": "α", "beta": "β", "gamma": "γ", "theta": "θ", "lambda": "λ",
    "mu": "μ", "sigma": "σ", "omega": "ω", "Delta": "Δ", "delta": "δ", "rho": "ρ", "phi": "φ",
}  # fmt: skip
_RAISED = str.maketrans("0123456789+-n", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ")
_LOWERED = str.maketrans("0123456789+-", "₀₁₂₃₄₅₆₇₈₉₊₋")


def _group(part: str) -> str:
    """Brackets around a part of several terms, so a fraction on one line keeps its meaning."""
    part = part.strip()
    return part if re.fullmatch(r"[\w.√²³]+", part) else f"({part})"


def plain_maths(text: str) -> str:
    """`\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}` becomes `(-b ± √(b² - 4ac)) / 2a`."""
    if not re.search(r"[\\^_$]", text):
        return text
    text = re.sub(r"\$|\\left|\\right(?![a-z])|\\[,;! ]", "", text)
    text = re.sub(r"\\(?:text|mathrm|mathbf)\{([^{}]*)\}", r"\1", text)
    # Powers first: their braces sit inside those of roots and fractions.
    text = re.sub(r"\^(?:\{([0-9n+-]+)\}|([0-9n]))", lambda m: (m[1] or m[2]).translate(_RAISED), text)
    text = re.sub(r"_(?:\{([0-9+-]+)\}|([0-9]))", lambda m: (m[1] or m[2]).translate(_LOWERED), text)
    before = None
    while before != text:  # from the inside out
        before = text
        text = re.sub(r"\\sqrt\{([^{}]*)\}", lambda m: "√" + _group(m[1]), text)
        text = re.sub(
            r"\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}", lambda m: f"{_group(m[1])} / {_group(m[2])}", text
        )
    text = re.sub(r"\\([A-Za-z]+)", lambda m: _SIGNS.get(m[1], m[1]), text)
    return re.sub(r"\s+", " ", text.replace("{", "").replace("}", "")).strip()
