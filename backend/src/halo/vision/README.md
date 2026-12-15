# 👁️ Vision

Turns a captured region and a question into **grounded observations**: what is on screen, and where.

- Input: PNG of the selected region + the question.
- Output: a description plus a list of elements with normalised boxes (`x, y, w, h` in 0–1).
- Uses a `VisionProvider`; never calls a model SDK directly.

`markup.py` draws the user's circle onto the screenshot in red before it goes to the model.
How well a model points at the right element is measured by [`evals/grounding`](../../../evals/grounding).
