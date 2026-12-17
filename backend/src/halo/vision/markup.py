"""Mark the user's circled area on the screenshot, so the model sees what they pointed at.

The desktop app sends the loop as points in fractions (0 to 1) of the screen. We draw it in
red, the colour the prompt tells the model to look for.
"""

from __future__ import annotations

import base64
import binascii
import io

from PIL import Image, ImageDraw

LOOP_COLOUR = (255, 45, 45)
MAX_SIDE = 1280


class BadImage(ValueError):
    """The screenshot could not be read."""


def decode_png(image_b64: str) -> Image.Image:
    try:
        raw = base64.b64decode(image_b64, validate=True)
        img = Image.open(io.BytesIO(raw))
        img.load()
    except (binascii.Error, ValueError, OSError) as exc:
        raise BadImage(f"the screenshot could not be read: {exc}") from exc
    return img.convert("RGB")


def prepare_screenshot(image_b64: str, loop: list[tuple[float, float]] | None) -> bytes:
    """Decode, downscale, draw the loop if there is one, and return PNG bytes."""
    return prepare_screenshots(image_b64, loop)[0]


def _png(img: Image.Image) -> bytes:
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


def prepare_screenshots(
    image_b64: str, loop: list[tuple[float, float]] | None
) -> tuple[bytes, bytes]:
    """The screenshot for the model, with the loop drawn in, and the same one without it, for
    pieces shown on the whiteboard."""
    img = decode_png(image_b64)
    if max(img.size) > MAX_SIDE:
        img.thumbnail((MAX_SIDE, MAX_SIDE))
    clean = _png(img)
    if loop and len(loop) >= 2:
        w, h = img.size
        points = [(min(max(x, 0.0), 1.0) * w, min(max(y, 0.0), 1.0) * h) for x, y in loop]
        if points[0] != points[-1]:
            points.append(points[0])  # close the loop
        width = max(3, round(max(w, h) / 320))
        ImageDraw.Draw(img).line(points, fill=LOOP_COLOUR, width=width, joint="curve")
    return _png(img), clean
