"""Render the 20 test screens to PNG and record where the right answer is.

    python evals/grounding/generate.py

Writes evals/grounding/screens/<id>.png and evals/grounding/cases.json. Uses the Microsoft Edge or
Chrome already installed on the machine (no browser download).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from screens import BASE_CSS, SCREENS

WIDTH, HEIGHT = 1280, 800

LOOP_JS = """
([x, y, w, h]) => {
  const pad = 14, cx = x + w / 2, cy = y + h / 2, rx = w / 2 + pad, ry = h / 2 + pad;
  const pts = [];
  for (let i = 0; i <= 80; i++) {           // a slightly wobbly, overlapping hand-drawn loop
    const t = (i / 80) * Math.PI * 2.15 - 0.4;
    const wob = 4 * Math.sin(i * 1.3);
    pts.push(`${(cx + (rx + wob) * Math.cos(t)).toFixed(1)},${(cy + (ry + wob) * Math.sin(t)).toFixed(1)}`);
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('style', 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:9999');
  svg.innerHTML = `<polyline points="${pts.join(' ')}" fill="none" stroke="#ff2d2d" stroke-width="4"
                    stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>`;
  document.body.appendChild(svg);
}
"""


def _box(page: Page, selector: str) -> list[float] | None:
    handle = page.query_selector(selector)
    if handle is None:
        return None
    bb = handle.bounding_box()
    if bb is None:
        return None
    return [bb["x"], bb["y"], bb["width"], bb["height"]]


def main() -> None:
    out_dir = HERE / "screens"
    out_dir.mkdir(exist_ok=True)
    cases = []
    with sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(channel="msedge")
        except Exception:  # noqa: BLE001 - Edge missing, try Chrome
            browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT}, device_scale_factor=1)
        for screen in SCREENS:
            page.set_content(f"<html><head><style>{BASE_CSS}</style></head><body>{screen.html}</body></html>")
            target = _box(page, "[data-target]")
            circle = _box(page, "[data-circle]")
            if circle:
                page.evaluate(LOOP_JS, circle)
            path = out_dir / f"{screen.id}.png"
            page.screenshot(path=str(path))
            expected = None
            if target:
                x, y, w, h = target
                expected = {"x": x / WIDTH, "y": y / HEIGHT, "w": w / WIDTH, "h": h / HEIGHT}
            if screen.expected_mode != "whiteboard" and expected is None:
                raise SystemExit(f"{screen.id}: no data-target element found")
            cases.append(
                {
                    "id": screen.id,
                    "category": screen.category,
                    "title": screen.title,
                    "image": f"screens/{path.name}",
                    "question": screen.question,
                    "circled": circle is not None,
                    "expected_mode": screen.expected_mode,
                    "expected_box": expected,
                    "note": screen.note,
                }
            )
            print(f"rendered {screen.id}")
        browser.close()
    (HERE / "cases.json").write_text(json.dumps(cases, indent=2), encoding="utf-8")
    print(f"wrote {len(cases)} cases to {HERE / 'cases.json'}")


if __name__ == "__main__":
    main()
