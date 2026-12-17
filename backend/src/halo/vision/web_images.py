"""A picture from the web for a lesson, from Wikimedia Commons or the lead picture of the
matching Wikipedia article: free to show, and chosen by people for teaching.

Only the few words of the search (such as "plant cell diagram") leave the computer; never the
screenshot or the question.
"""

from __future__ import annotations

import asyncio
import base64
import io
import logging
from typing import Any

import httpx
from PIL import Image

log = logging.getLogger(__name__)

COMMONS = "https://commons.wikimedia.org/w/api.php"
WIKIPEDIA = "https://en.wikipedia.org/w/api.php"
HEADERS = {
    "User-Agent": "Halo/0.1 (open-source desktop tutor; https://github.com/samuelOndata/halo)"
}
# Diagrams are often drawings (SVG): Wikimedia sends those as PNG thumbnails too.
MIMES = ("image/jpeg", "image/png", "image/svg+xml", "image/gif", "image/webp")


async def _api(client: httpx.AsyncClient, url: str, params: dict[str, str], timeout: float) -> Any:
    """One search, tried again once when Wikimedia says it is too busy."""
    for attempt in range(2):
        response = await client.get(
            url, params={"action": "query", "format": "json", **params},
            headers=HEADERS, timeout=timeout,
        )  # fmt: skip
        response.raise_for_status()
        body = response.json()
        if "error" not in body:
            return body.get("query", {}).get("pages", {})
        if attempt == 0:
            await asyncio.sleep(0.8)
    return {}


def _ordered(pages: Any) -> list[dict[str, Any]]:
    return sorted(pages.values(), key=lambda p: p.get("index", 99)) if pages else []


async def _commons(client: httpx.AsyncClient, query: str, timeout: float) -> list[str]:
    pages = await _api(
        client,
        COMMONS,
        {
            "generator": "search", "gsrsearch": query, "gsrnamespace": "6", "gsrlimit": "5",
            "prop": "imageinfo", "iiprop": "url|mime", "iiurlwidth": "640",
        },
        timeout,
    )  # fmt: skip
    urls = []
    for page in _ordered(pages):
        info = (page.get("imageinfo") or [{}])[0]
        if info.get("mime") in MIMES and info.get("thumburl"):
            urls.append(info["thumburl"])
    return urls


async def _wikipedia(client: httpx.AsyncClient, query: str, timeout: float) -> list[str]:
    pages = await _api(
        client,
        WIKIPEDIA,
        {
            "generator": "search", "gsrsearch": query, "gsrlimit": "3",
            "prop": "pageimages", "piprop": "thumbnail", "pithumbsize": "640",
        },
        timeout,
    )  # fmt: skip
    return [p["thumbnail"]["source"] for p in _ordered(pages) if p.get("thumbnail")]


async def _download(
    client: httpx.AsyncClient, url: str, timeout: float
) -> tuple[str, float] | None:
    got = await client.get(url, headers=HEADERS, timeout=timeout)
    got.raise_for_status()
    img = Image.open(io.BytesIO(got.content)).convert("RGBA")
    if img.width < 120 or img.height < 90:
        return None
    sheet = Image.new("RGBA", img.size, "white")  # see-through drawings on white paper
    img = Image.alpha_composite(sheet, img).convert("RGB")
    img.thumbnail((640, 640))
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=85)
    return "data:image/jpeg;base64," + base64.b64encode(
        out.getvalue()
    ).decode(), img.width / img.height


async def find_picture(
    client: httpx.AsyncClient, query: str, timeout: float = 6.0
) -> tuple[str, float] | None:
    """The best matching picture as a JPEG data URI and its width over its height, or None."""
    query = " ".join(query.split())[:80]
    if not query:
        return None
    for source in (_commons, _wikipedia):
        try:
            for url in (await source(client, query, timeout))[:3]:
                picture = await _download(client, url, timeout)
                if picture:
                    return picture
        except (httpx.HTTPError, OSError, ValueError) as exc:
            log.info("no web picture for %r from %s: %r", query, source.__name__, exc)
    return None
