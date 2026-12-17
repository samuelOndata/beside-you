"""Plot a function the model names, such as "x^2 - 4", without ever running its text as code."""

from __future__ import annotations

import ast
import math
import operator
import re

_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}
_FUNCS = {
    "sin": math.sin, "cos": math.cos, "tan": math.tan, "sqrt": math.sqrt, "abs": abs,
    "log": math.log10, "ln": math.log, "exp": math.exp,
}  # fmt: skip
_NAMES = {"pi": math.pi, "e": math.e}
ALLOWED = (ast.Expression, ast.BinOp, ast.UnaryOp, ast.Constant, ast.Load, *_OPS)


class BadFunction(ValueError):
    """Not a function of x that can be plotted safely."""


def parse_function(text: str) -> ast.Expression:
    """Read "y = 2x^2 - 3" as an expression in x. Only numbers, x and a few functions."""
    text = text.split("=")[-1].strip().replace("^", "**").replace("×", "*").replace("−", "-")
    text = text.replace("²", "**2").replace("³", "**3").replace("√", "sqrt")
    text = re.sub(r"(\d)\s*([a-z(])", r"\1*\2", text)  # 2x -> 2*x, 3(x+1) -> 3*(x+1)
    text = re.sub(r"\)\s*([\w(])", r")*\1", text)  # (x+1)(x-1)
    if len(text) > 80:
        raise BadFunction("too long")
    try:
        tree = ast.parse(text, mode="eval")
    except SyntaxError as exc:
        raise BadFunction(str(exc)) from exc
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            if not isinstance(node.func, ast.Name) or node.func.id not in _FUNCS or node.keywords:
                raise BadFunction("unknown function")
        elif isinstance(node, ast.Name):
            if node.id != "x" and node.id not in _FUNCS and node.id not in _NAMES:
                raise BadFunction(f"unknown name {node.id}")
        elif not isinstance(node, ALLOWED):
            raise BadFunction(f"not allowed: {type(node).__name__}")
        if isinstance(node, ast.Constant) and not isinstance(node.value, (int, float)):
            raise BadFunction("only numbers")
    return tree


def _eval(node: ast.AST, x: float) -> float:
    if isinstance(node, ast.Expression):
        return _eval(node.body, x)
    if isinstance(node, ast.Constant):
        return float(node.value)
    if isinstance(node, ast.Name):
        return x if node.id == "x" else _NAMES[node.id]
    if isinstance(node, ast.UnaryOp):
        return float(_OPS[type(node.op)](_eval(node.operand, x)))
    if isinstance(node, ast.BinOp):
        left, right = _eval(node.left, x), _eval(node.right, x)
        if isinstance(node.op, ast.Pow) and abs(right) > 12:
            raise OverflowError
        return float(_OPS[type(node.op)](left, right))
    if isinstance(node, ast.Call):
        return float(_FUNCS[node.func.id](_eval(node.args[0], x)))  # type: ignore[union-attr]
    raise BadFunction("not allowed")


def sample(
    text: str, low: float = -5, high: float = 5, count: int = 81
) -> list[tuple[float, float | None]]:
    """Points of the curve; None where it is not defined, such as 1/x at 0."""
    tree = parse_function(text)
    points: list[tuple[float, float | None]] = []
    for i in range(count):
        x = low + (high - low) * i / (count - 1)
        try:
            y: float | None = _eval(tree, x)
            if y is not None and (math.isnan(y) or math.isinf(y) or abs(y) > 1e6):
                y = None
        except (ZeroDivisionError, ValueError, OverflowError):
            y = None
        points.append((x, y))
    if sum(y is not None for _, y in points) < count // 3:
        raise BadFunction("hardly defined on this range")
    return points
