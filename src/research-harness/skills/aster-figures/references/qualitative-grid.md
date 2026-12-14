---
summary: "Qualitative examples: inputs and each method's outputs in a grid, text cards, the project's pictures, checks."
when: Showing example outputs, samples, failure cases or a side-by-side comparison of methods on the same inputs.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+kit\s+(?:card|mark|image|patches)\b
  paths:
    - '**/data/*/*.png'
    - '**/data/*/*.jpg'
  prompt:
    - qualitative figure
    - qualitative examples figure
    - qualitative comparison figure
    - qualitative results figure
    - sample grid
    - side-by-side samples
    - example outputs figure
    - generated samples figure
    - failure cases figure
    - input and output grid
    - same inputs for every method
  ko:
    - 정성적 결과 그림
    - 정성 비교 그림
    - 정성적 예시 그림
    - 정성적 그림
    - 샘플 그리드
    - 생성 결과 비교 그림
    - 실패 사례 그림
---

# Qualitative examples

Read this for a grid of example inputs and each method's outputs, or a figure built from the paper's own pictures.

## Why

Qualitative figures persuade by what the reader can see, so the pictures carry the figure. Every method must see the same inputs, and the pictures must be large enough to judge: fewer, larger pictures beat a row of thumbnails.

## Do

- _Qualitative examples_ (`examples`): inputs and each method's outputs in a grid, the same
  inputs for every method, column headers with ours in the accent, 2–4 rows. Text answers are
  cards with the decisive span highlighted and a check or cross; equal cells, no captions
  inside them.

- `fig.examples({ id, x, y, w, h, columns: ['Input', 'Baseline', 'Ours'], rows: [[cell, …]], rowLabels, highlightColumn, arrows })`: a cell is a photo (`'cat'`, `{ src }`), a text card (`{ text, role, highlights }`) or plain text, any with `mark: 'check' | 'cross'`. `highlightColumn` prints ours in the accent; `arrows: true` joins the input column to the first output. Cell ids are `<id>-r<r>c<c>`.
- Text answers: `fig.card({ id, w, text, role, highlights: [{ text, color }], mark })`; the decisive span is highlighted, right and wrong take the `good` and `bad` roles.

**The paper's own pictures.** When the project has the paper's images (`data/<figure>/`), they
are the figure: show them large, half an inch (72 units) or more each and the key one larger;
fewer, larger pictures beat a row of thumbnails. `image({ src, w, h })` fills the slot (cover,
with a kit warning when it cuts over a third), `fit: 'contain'` keeps the whole picture, `view`
(0–1) or `crop` (pixels) picks a part such as one sprite-sheet cell, and `patches({ src, rows,
cols })` cuts a picture into a patch grid. `small-picture` warns below a third of an inch; icons
(crops of 64 px or less, or `icon: true`) stay small. `image` places at once, await or not.

- Cut patches with `image({ patch, of })`; `image({ mask, prompt })` draws a segmentation.

## Don't

- Mix inputs between methods or rows, or put captions inside the cells.
- Show stock photos as results: CC0 stand-ins (`image({ kind: 'cat' })`) are for layout only; ask the person for a few samples or a dataset folder and use theirs.
- Shrink pictures below a third of an inch (`small-picture`); icons are crops of 64 px or less or `icon: true`.

## Checklist

- [ ] Same inputs for every method; 2 to 4 rows; equal cells.
- [ ] Column headers name the methods, ours in the accent.
- [ ] Each picture is 72 units (half an inch) or more at print, the key one larger.
- [ ] Text cards highlight the decisive span with a check or cross.
- [ ] The project's own images are used; stand-ins are named as such.

## Recovery

- A picture is cut over a third by the cover fit: use `fit: 'contain'` or set `view` or `crop`.
- Too many columns for the page: fewer examples or `rows`; say what was dropped.
- Images missing from `data/<figure>/`: ask once, and draw layout with stand-ins named as such.
