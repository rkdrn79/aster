---
name: aster-figures
description: 'Draws and revises editable paper figures: teaser, method or pipeline diagram, result and training plots, ablation, qualitative grid, attention map, 3D scene. Use when asked to draw, plot, redraw or restyle a figure (그림, 피규어, 플롯, 도식). Not for paper text (aster-writing) or statistics (aster-analysis).'
metadata:
  display-name: Aster figures
  short-description: Draw editable paper figures and plots
---

# Figures

Draws and revises a paper figure as editable shapes (a diagram) or a Python plot, with `node H/cli.mjs figures …`. `H` is the harness folder that `aster research harness-path` points into; `aster-core` explains it.

## Rules

- A diagram is an Excalidraw scene of editable shapes made by one script, `<figures>/src/<slug>.figure.mjs`, that imports the kit through `./aster-figures-kit.mjs` (never H's absolute path); never a flat image. A plot is a Python script, `<figures>/src/<slug>.plot.py`. Commit the script with the figure so it can be regenerated.
- Figures live in `<record root>/figures/<slug>.excalidraw` (`.aster/figures/`, or `research/figures/` in an older project); `figures new` puts them there. An older figure beside the manuscript (`paper/figures/<slug>.excalidraw`) stays there and is edited in place; `figures list` shows where each one lives.
- Aster on the person's computer writes `<slug>.svg`, the vector `<slug>.pdf` and a PNG preview of exactly what the PDF shows, in the background whenever it runs and is connected to the project, the figure open or not. Never write those, and never ask the person to open a figure so it renders.
- When `figures preview` says Aster is not connected, do not wait: go on from `figures check` and `figures show`, and say the preview appears once Aster is running and connected.
- The paper receives a figure only when the person asks (`figures publish --figure <slug>`). Never add the `\includegraphics` line unasked.
- Before drawing, find 2 or 3 reference figures (`figures refs`) unless references are off, and write the three-line design brief in the chat.
- Before rendering, check the drawing against the method's text, not the request's wording.
- After every edit run `figures check`, then `figures preview`, and judge the PNG; at most three rounds.
- The person's hand edits win: build on them, never "fix" what they placed, and release one with `figures edits --release` only after they agree.
- Mark a deliberate choice (`intentional: true`, `fig.allow`) and say why; do not work around the lint.

## Route

Open a reference as `references/<name>.md` beside this file, or run `aster skills get aster-figures --reference <name>`. Read the row for the figure you draw and the steps you reach; each reference stands alone.

| Figure or step                                               | Read                                     |
| ------------------------------------------------------------ | ---------------------------------------- |
| **Kinds of diagram**                                         |                                          |
| Teaser, motivation figure, prior work against ours           | `references/teaser.md`                   |
| Method overview from a method section (Figure 2)             | `references/method-overview.md`          |
| Model architecture, method pipeline, U-Net, state fan-out    | `references/pipeline-architecture.md`    |
| Agent loop, RLHF loop, feedback or gradient path             | `references/loops-and-feedback.md`       |
| Data pipeline, dataset construction                          | `references/data-pipeline.md`            |
| Qualitative examples, sample grids, the paper's own pictures | `references/qualitative-grid.md`         |
| Attention map, similarity matrix, heatmap                    | `references/attention-heatmap.md`        |
| 3D scene: rays, cones, cameras, volumes                      | `references/3d-perspective-scene.md`     |
| 3D templates and worked scripts (nerf-rays, mip-cone, swin)  | `references/perspective-templates.md`    |
| Physical objects: robot arm, GPU rack, a room                | `references/illustrations.md`            |
| Densities, flows, loss surfaces, manifolds, 4D in a diagram  | `references/science-glyphs.md`           |
| **Plots**                                                    |                                          |
| Any plot: the script, commands, checks                       | `references/data-figures.md`             |
| A metric against a swept variable, mean over seeds           | `references/results-line-plot.md`        |
| Grouped bars, significance, radar                            | `references/results-bar-plot.md`         |
| Scatter, correlation, trade-offs, embeddings                 | `references/scatter-and-correlation.md`  |
| Ablation or sensitivity                                      | `references/ablation-figure.md`          |
| Training curves from Runs                                    | `references/training-curves.md`          |
| A table drawn as a figure                                    | `references/tables.md`                   |
| Toy maths, paths, fields, surfaces in Python                 | `references/science-plots.md`            |
| A plot placed inside a diagram                               | `references/plots-in-diagrams.md`        |
| **Steps and craft**                                          |                                          |
| Reference figures first, the references switch               | `references/reference-figures.md`        |
| The drawing script: commands, kit, worked examples           | `references/draw-with-kit.md`            |
| Page size, panels, (a)(b)(c), small pages                    | `references/multi-panel-layout.md`       |
| Arrows, elbows, return paths                                 | `references/arrows-and-routing.md`       |
| Labels, math, fonts, operators, code cards                   | `references/labels-math-and-type.md`     |
| Colour, palettes, trained and frozen marks                   | `references/colour-and-style.md`         |
| The paper look, the focus, the design pass                   | `references/paper-look-and-focus.md`     |
| Showing the loss or objective                                | `references/loss-and-objective.md`       |
| Checking the drawing against the method                      | `references/correctness-check.md`        |
| Check, preview, critique, publish; preview messages          | `references/preview-and-check-loop.md`   |
| Careful drawing and the art director review                  | `references/art-director-review.md`      |
| Hand edits by the person                                     | `references/editing-person-changes.md`   |
| Area, recreate, selection and sketch requests; scene format  | `references/area-and-recreate.md`        |
| Concept image and hybrid (generated art)                     | `references/concept-image-and-hybrid.md` |

## Workflow

- [ ] `figures context` for the method text; read the Route row for this figure.
- [ ] `figures refs --figure <slug> --for "<what it shows>"`; write the brief (the one idea, the data, the hero, what is left out).
- [ ] Draw: `figures new --name "<name>"`, edit the script, `figures run --figure <slug>`. A plot: `figures plot new --name "<name>" --kind <kind>`, `figures plot run`.
- [ ] `figures check`: fix every ERROR. `figures preview`: open the PNGs and look.
- [ ] `figures critique` once; make its cuts before polishing.
- [ ] Reply with a proposed caption, anything left out or assumed, and whether the preview was missing.

## Gotchas

- `figures new` takes no `--kind`: kinds belong to plots (`figures plot new --kind bars`) and to `figures refs --kind`. A figure starts from a template or a worked example (`figures kit templates`, `figures kit examples <name> --figure <slug>`).
- The kit's units are 144 per inch (1 pt is 2). A single column is 3.25 in wide, a double column 6.75 in; a double-column page you size yourself stays 2.8 in tall or less; text is 7 pt or more.
- A page the person or Aster set is kept and filled. Do not ask about its size.
- A preview older than the file shows an earlier version: never judge from it.

## Good / bad

- Good: "Brief: the idea is that prior work forgets the start of a long context; the data is one 1,024-token document; the hero is the sliding window; left out: tokenizer, embeddings." The figure follows it, with a real example on both sides.
- Bad: three boxes named "Text", "Model", "Output" joined by arrows, with a pastel fill per box type.
- Good: a plot that reads `metrics.jsonl` with `ap.load_runs`, ours in the accent, band named in the caption.
- Bad: retyped numbers, `plt.savefig`, a title inside the plot.

## Recovery

- `figures check` reports an ERROR: fix it and run again; fix each warning or explain it in the reply.
- `figures preview` fails, times out or is not connected: `references/preview-and-check-loop.md` says what each message means.
- The script fails: its message names the call; `figures kit <name>` prints that call's options.
- Three rounds are used and a gap remains: say what still differs; do not loop.

## Do not use when

- The task is paper text or a caption (aster-writing), or statistics and LaTeX tables of numbers.
- The task is a logo, a slide or a dashboard chart outside a paper.
- The words "figure out" mean work something out, as in "figure out why the loss diverged".
