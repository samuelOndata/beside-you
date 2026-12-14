"""Grounding eval: ask a vision model about 20 screens and score the answers.

    python evals/grounding/run.py                       # qwen3-vl:4b-instruct, all 20 cases
    python evals/grounding/run.py --model qwen3-vl:2b
    python evals/grounding/run.py --only s01_ide_run t01_line_spike

Pass mark: the right mode in at least 16 of 20, and highlights or targets on the right
element in at least 14 of 20.

Writes evals/grounding/results/<model>-<time>/: report.md, results.json and one annotated image
per case (green = where the answer should point, red = where the model pointed).
"""

from __future__ import annotations

import argparse
import asyncio
import io
import json
import statistics
import time
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageDraw

from beside_you.evaluation import score_case
from beside_you.providers.base import VisionRequest
from beside_you.providers.ollama import OllamaVision
from beside_you.reasoning.answer import Answer, AnswerParseError, Box, parse_answer

HERE = Path(__file__).resolve().parent
MODE_PASS, POINT_PASS = 16, 14
MAX_SIDE = 1280


def load_png(path: Path) -> bytes:
    """Read a screenshot, downscaled so its longest side is at most MAX_SIDE."""
    img = Image.open(path).convert("RGB")
    if max(img.size) > MAX_SIDE:
        img.thumbnail((MAX_SIDE, MAX_SIDE))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def annotate(src: Path, dst: Path, expected: Box | None, answer: Answer | None) -> None:
    img = Image.open(src).convert("RGB")
    w, h = img.size
    draw = ImageDraw.Draw(img)

    def rect(b: Box, colour: str, width: int) -> None:
        draw.rectangle([b.x * w, b.y * h, (b.x + b.w) * w, (b.y + b.h) * h], outline=colour, width=width)

    if expected:
        rect(expected, "#00c853", 4)
    if answer:
        for n, step in enumerate(answer.steps, 1):
            if step.box:
                rect(step.box, "#ff1744", 3)
                cx, cy = step.box.center
                draw.ellipse([cx * w - 5, cy * h - 5, cx * w + 5, cy * h + 5], fill="#ff1744")
                draw.text((step.box.x * w + 4, step.box.y * h + 2), str(n), fill="#ff1744")
    img.save(dst)


async def run(model: str, url: str, only: list[str] | None) -> Path:
    cases = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))
    if only:
        cases = [c for c in cases if c["id"] in only]
    stamp = datetime.now().strftime("%Y%m%d-%H%M")
    out = HERE / "results" / f"{model.replace(':', '-')}-{stamp}"
    out.mkdir(parents=True, exist_ok=True)

    provider = OllamaVision(url=url, model=model)
    rows = []
    try:
        for case in cases:
            img_path = HERE / case["image"]
            expected = Box(**case["expected_box"]) if case["expected_box"] else None
            request = VisionRequest(
                image_png=load_png(img_path), question=case["question"], circled=case["circled"]
            )
            started = time.perf_counter()
            raw, answer, error = "", None, ""
            try:
                raw = await provider.complete(request)
                answer = parse_answer(raw)
            except AnswerParseError as exc:
                error = f"unreadable answer: {exc}"
            except Exception as exc:  # noqa: BLE001  # network, model not pulled, timeout...
                error = f"{type(exc).__name__}: {exc}"
            seconds = time.perf_counter() - started
            score = score_case(answer, case["expected_mode"], expected)
            annotate(img_path, out / f"{case['id']}.png", expected, answer)
            row = {
                **case,
                "seconds": round(seconds, 1),
                "mode": answer.mode if answer else None,
                "mode_ok": score.mode_ok,
                "pointing_ok": score.pointing_ok,
                "predicted_box": score.predicted_box.model_dump() if score.predicted_box else None,
                "first_say": answer.steps[0].say if answer else "",
                "steps": len(answer.steps) if answer else 0,
                "error": error,
                "raw": raw,
            }
            rows.append(row)
            print(
                f"{case['id']:<22} mode {'OK ' if score.mode_ok else 'BAD'} ({row['mode']}) "
                f"pointing {'OK ' if score.pointing_ok else 'BAD'} {seconds:5.1f}s {error}"
            )
    finally:
        await provider.aclose()

    (out / "results.json").write_text(json.dumps(rows, indent=2), encoding="utf-8")
    write_report(out, model, rows)
    return out


def write_report(out: Path, model: str, rows: list[dict]) -> None:
    n = len(rows)
    modes = sum(r["mode_ok"] for r in rows)
    points = sum(r["pointing_ok"] for r in rows)
    boxed = [r for r in rows if r["expected_box"]]
    box_hits = sum(r["pointing_ok"] for r in boxed)
    times = [r["seconds"] for r in rows if not r["error"]] or [0.0]
    full = n == 20
    lines = [
        f"# Grounding eval: {model}",
        "",
        f"Run on {datetime.now():%d %b %Y %H:%M}, {n} screens.",
        "",
        "| Check | Result | Plan target | Pass |",
        "|---|---|---|---|",
        f"| Right mode picked | {modes} of {n} | 16 of 20 | {'yes' if full and modes >= MODE_PASS else ('n/a' if not full else 'no')} |",
        f"| Pointing on the right element | {points} of {n} | 14 of 20 | {'yes' if full and points >= POINT_PASS else ('n/a' if not full else 'no')} |",
        f"| Of which on-screen boxes only | {box_hits} of {len(boxed)} | | |",
        f"| Seconds per answer (median / slowest) | {statistics.median(times):.1f} / {max(times):.1f} | | |",
        "",
        ("Software screens: "
        f"mode {sum(r['mode_ok'] for r in rows if r['category'] == 'software')}, "
        f"pointing {sum(r['pointing_ok'] for r in rows if r['category'] == 'software')}. "
        "Subject screens: "
        f"mode {sum(r['mode_ok'] for r in rows if r['category'] == 'subject')}, "
        f"pointing {sum(r['pointing_ok'] for r in rows if r['category'] == 'subject')}."),
        "",
        "| Screen | Question | Expected | Got | Mode | Pointing | Seconds | First sentence |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for r in rows:
        say = (r["first_say"] or r["error"]).replace("|", "/").replace("\n", " ")[:120]
        lines.append(
            f"| [{r['id']}]({r['id']}.png) | {r['question']} | {r['expected_mode']} | {r['mode'] or '-'} | "
            f"{'yes' if r['mode_ok'] else 'no'} | {'yes' if r['pointing_ok'] else 'no'} | {r['seconds']} | {say} |"
        )
    lines += ["", "Green box: where the answer should point. Red boxes: where the model pointed, numbered by step."]
    (out / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines[4:9]))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--model", default="qwen3-vl:4b-instruct")
    parser.add_argument("--url", default="http://127.0.0.1:11434")
    parser.add_argument("--only", nargs="*")
    args = parser.parse_args()
    out = asyncio.run(run(args.model, args.url, args.only))
    print(f"\nReport: {out / 'report.md'}")


if __name__ == "__main__":
    main()
