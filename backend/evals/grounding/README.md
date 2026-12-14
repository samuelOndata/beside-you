# Grounding eval

Can a vision model look at one screenshot, pick the right kind of answer, and point at the
right thing? This eval measures it on 20 screens, so models and prompts can be compared.

## What it does

1. `screens.py` holds 20 test screens written as small HTML pages: 10 software screens (code
   editor, spreadsheet, design tool, settings, email, project board) and 10 subject screens
   (charts, a formula, a diagram, articles, the periodic table). Six of them have a red
   hand-drawn loop, as if the user had circled something.
2. `generate.py` renders them to `screens/*.png` and writes `cases.json` with the question,
   the expected mode and the exact box of the element a good answer points at.
3. `run.py` sends each screenshot and question to the model, parses the answer with the
   app's own answer format (`beside_you.reasoning.answer`), and scores it with
   `beside_you.evaluation`.

## Run it

```bash
cd backend
pip install -e ".[dev,evals]"
ollama pull qwen3-vl:4b-instruct   # the non-thinking variant: much faster
python evals/grounding/generate.py # only needed after editing screens.py
python evals/grounding/run.py      # add --model qwen3-vl:2b or qwen3-vl:8b to compare
```

The report lands in `evals/grounding/results/<model>-<time>/report.md`, with one annotated
image per screen: green is where the answer should point, red is where the model pointed.

## Pass mark

- Right mode in at least 16 of 20.
- Highlights or targets on the right element in at least 14 of 20. For the 4 whiteboard
  questions there is nothing on screen to point at, so they count when the model answers
  with a drawing.

Qwen3-VL 4B (instruct) through Ollama scores 17 of 20 on mode and 15 of 20 on pointing.

## Adding real screenshots

Add an entry to `cases.json` with `"image"` pointing at your PNG and `"expected_box"` as
fractions of the image (`x`, `y`, `w`, `h` from 0 to 1). `generate.py` rewrites
`cases.json`, so keep real cases in a copy if you regenerate.
