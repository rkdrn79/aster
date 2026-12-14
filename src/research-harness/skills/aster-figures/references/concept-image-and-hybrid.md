---
summary: The experimental concept image (redraw) and hybrid (generated art plus vector text) modes, with figures art.
when: 'The request says the concept image switch is on, either as "concept then redraw" or "hybrid: generated art + vector text".'
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:art\b|kit\s+art\b)
    - codex\s+exec\b[^\n]*image_generation
  paths:
    - '**/art/*/*.prompt.txt'
    - '**/references/*-concept.png'
    - '**/art/*/*.grid.png'
  prompt:
    - concept image
    - hybrid figure
    - generated art
    - figures art
    - textless art
    - image generation for the figure
    - art slot
    - concept then redraw
  ko:
    - 컨셉 이미지
    - 하이브리드 그림
    - 생성한 이미지
    - 이미지 생성으로
    - 컨셉 그림
---

# Concept image and hybrid figures

Read this only when the concept image switch is on (experimental, off by default). The request says which of the two modes applies.

## Why

An image model draws large pictorial parts well (a photo on a plane, an object in a grid box, a volume) and draws small icons as clip art and counts wrongly. The hybrid mode lets it draw only those parts, textless, while the kit keeps everything precise as editable vector. In the benchmark the hybrid won 2 of 3 tasks, by a margin near the judging noise, so the default stays "concept, then redraw" unless the person picks hybrid.

## Do

Concept image (experimental; only when its switch is on): before drawing, generate one concept image of the figure with Codex's image generation (your own image tool when you are Codex, else `codex exec --enable image_generation`), save it as `references/<slug>-concept.png` in the figures folder, then recreate it as editable shapes the way a recreation reads a reference: positions and sizes measured from the image scaled to the page width, in the paper look, with every word, symbol and formula taken from the paper, never from the image (image models misspell and invent labels). It is a sketch to measure, not a reference to keep: its colours and type give way to the paper look. With careful drawing on too, the concept image is one sketch, not the plan: draw its composition roughly as one of s1–s4 (say which in `--sketches`), the others your own compositions, and the pick goes by composition as for any sketch.

Hybrid figure (experimental; only when the concept image switch is on with "hybrid: generated art + vector text"): an image model draws only the illustrative parts, without any text, and you lay out the figure with the kit and draw everything precise over them as editable vector. Lay the figure out first (brief, references, structure, the page) and decide each illustrative slot with its place and size: a 3D scene or lit volume box, an object, a photo-textured oblique plane, a rendered sample the project has no picture for. Small icons (cameras, lamps, a sun) come out as clip art: draw them with the kit. Everything precise stays kit work: all text, math, arrows, brackets, labels, panel captions, plain boxes, exact counts (grids, windows, patches: `art.grid` or `fig.quadGrid` over the art) and the project's own pictures. For each slot, or one band of several (`--split` cuts separate objects apart), write `art/<slug>/<part>.prompt.txt` in the figures folder: the parts in plain visual words, never a paper's, method's or figure's name and never "the X figure" (image models recall published figures and copy them), no text in it, every prompt of the figure ending with the same STYLE line (one light direction, one palette); then `figures art --figure <slug> --part <part> --gen --aspect <slot w/h>` (at most 4 images a figure; `--ref` passes one of the project's own pictures as content, never a published figure). Open each grid image it writes: regenerate a part with letters, numbers, a wrong count or view, or draw it with the kit. Place each with `fig.art({ id, part, x, y, w | h, anchors })`, anchors read off the grid image as shares [u, v] (a plane's corners tl, tr, br, bl are found for you; `grid({ veil: 40 })` keeps lines readable over a photo), and set labels, math and arrows at `art.at(name)`; at print size check each label sits beside or on a clear part of its object, each arrow ends on the drawn object, and the art and the vector agree.

`figures art` forms, as the CLI prints them:

- `figures art --figure <slug> --part <name> --gen --aspect W/H [--ref data/<figure>/x.png] [--model M]` generates one image from `art/<slug>/<name>.prompt.txt` (about 35 to 55 seconds each; at most 4 per figure).
- `figures art --figure <slug> --part <name> --from <png>` takes an image you made; `--prep` prepares the last image again; `--split` cuts separate objects apart; `--soft` keeps light parts see-through.
- It keys out the white, trims, and writes `<name>.png` and `<name>.grid.png`; alone it lists the parts so far.

## Don't

- Put a paper's, method's or figure's name in a prompt, or hand it a published figure: image models recall and copy them.
- Take words, symbols or formulas from the image; they come from the paper.
- Keep a generated icon (a camera, a lamp, a sun): draw it with the kit.
- Count anything in the art (grids, windows, patches); put the exact count over it as vector.

## Checklist

- [ ] The figure was laid out first; each art slot has a place, a size and a prompt without text.
- [ ] Every prompt ends with the same STYLE line.
- [ ] Each grid image was opened; parts with letters, numbers or a wrong count were regenerated or redrawn.
- [ ] At print size each label sits on a clear part and each arrow ends on a drawn object.

## Recovery

- Image generation unavailable or failing: say so, and draw the parts with the kit (`figures kit illustrations <words>`).
- An anchor is off: read it again from the grid image as shares `[u, v]`; a plane's corners are found for you.
