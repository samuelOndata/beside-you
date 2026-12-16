"""Cut a piece out of the screenshot, to show on the whiteboard next to the explanation."""

from __future__ import annotations

import base64
import io
from typing import Protocol

from PIL import Image

MAX_WIDTH = 640


class Region(Protocol):
    """A rectangle as fractions of the screenshot."""

    x: float
    y: float
    w: float
    h: float


def crop_picture(png: bytes, region: Region) -> tuple[str, float] | None:
    """The region with a little room around it, as a data URI and its width over its height.

    Nothing when the region is most of the screen: the user is already looking at that.
    """
    if region.w * region.h > 0.45:
        return None
    try:
        img = Image.open(io.BytesIO(png)).convert("RGB")
    except OSError:
        return None
    w, h = img.size
    # Widen thin or tiny regions, so the picture is readable and never a sliver.
    cx, cy = (region.x + region.w / 2) * w, (region.y + region.h / 2) * h
    cw, ch = max(region.w * w * 1.2, w * 0.12), max(region.h * h * 1.2, h * 0.1)
    cw, ch = max(cw, ch * 0.8), max(ch, cw * 0.4)
    cw, ch = min(cw, w), min(ch, h)
    left = min(max(cx - cw / 2, 0), w - cw)
    top = min(max(cy - ch / 2, 0), h - ch)
    piece = img.crop((round(left), round(top), round(left + cw), round(top + ch)))
    if piece.width < 2 or piece.height < 2:
        return None
    if piece.width > MAX_WIDTH:
        piece.thumbnail((MAX_WIDTH, MAX_WIDTH))
    out = io.BytesIO()
    piece.save(out, format="JPEG", quality=85)
    uri = "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode("ascii")
    return uri, piece.width / piece.height
