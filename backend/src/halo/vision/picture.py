"""Cut a piece out of the screenshot, to show on the whiteboard next to the explanation."""

from __future__ import annotations

import base64
import io
from typing import Protocol

from PIL import Image, ImageDraw

MAX_WIDTH = 640


class Region(Protocol):
    """A rectangle as fractions of the screenshot."""

    x: float
    y: float
    w: float
    h: float


def crop_picture(png: bytes, region: Region, ring: bool = False) -> tuple[str, float] | None:
    """The region with a little room around it, as a data URI and its width over its height.
    With `ring`, a thin oval marks the region, the way the user circled it.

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
    room = 1.7 if ring else 1.2  # an oval round a box reaches past its corners
    cw, ch = max(region.w * w * room, w * 0.12), max(region.h * h * room, h * 0.1)
    cw, ch = max(cw, ch * 0.8), max(ch, cw * 0.4)
    cw, ch = min(cw, w), min(ch, h)
    left = min(max(cx - cw / 2, 0), w - cw)
    top = min(max(cy - ch / 2, 0), h - ch)
    if ring:  # drawn large and shrunk, so its edge is smooth
        big = img.crop((round(left), round(top), round(left + cw), round(top + ch))).resize(
            (round(cw * 3), round(ch * 3))
        )
        x1, y1 = (region.x * w - left) * 3, (region.y * h - top) * 3
        x2, y2 = x1 + region.w * w * 3, y1 + region.h * h * 3
        width = max(5, round(min(big.size) / 60))
        mx, my = (x2 - x1) * 0.2 + 9, (y2 - y1) * 0.2 + 9
        ImageDraw.Draw(big).ellipse(
            (x1 - mx, y1 - my, x2 + mx, y2 + my), outline=(229, 72, 77), width=width
        )
        piece = big.resize((round(cw), round(ch)), Image.Resampling.LANCZOS)
    else:
        piece = img.crop((round(left), round(top), round(left + cw), round(top + ch)))
    if piece.width < 2 or piece.height < 2:
        return None
    if piece.width > MAX_WIDTH:
        piece.thumbnail((MAX_WIDTH, MAX_WIDTH))
    out = io.BytesIO()
    piece.save(out, format="JPEG", quality=85)
    uri = "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode("ascii")
    return uri, piece.width / piece.height
