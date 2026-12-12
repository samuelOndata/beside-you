# 👁️ Vision

Turns a captured region and a question into **grounded observations**: what is on screen, and where.

- Input: PNG of the selected region + the question.
- Output: a description plus a list of elements with normalised boxes (`x, y, w, h` in 0–1).
- Uses a `VisionProvider`; never calls a model SDK directly.

**M0 goal:** measure how often Qwen3-VL 4B points at the right element on a set of real screenshots.
