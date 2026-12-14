---
summary: 'Attention maps and heatmaps: masks, similarity matrices, overlays on images, one colour scale, compact colour bars.'
when: Showing attention, saliency, activations, a similarity matrix or any heatmap over tokens, patches or an image.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:plot\s+new\b[^\n]*--kind\s+(?:heat|slices)|kit\s+(?:attention|matrix|features|patches|highlight)\b)
  kinds:
    - heat
    - slices
    - attention
  prompt:
    - attention map
    - attention maps
    - attention heatmap
    - attention visualization
    - attention mask figure
    - heatmap figure
    - saliency map
    - grad-cam
    - similarity matrix figure
    - activation map
    - cross-attention maps
    - attention pattern figure
  ko:
    - 어텐션 맵
    - 어텐션 히트맵
    - 어텐션 시각화
    - 히트맵 그림
    - 활성화 맵
    - 유사도 행렬 그림
    - 어텐션 마스크 그림
    - 어텐션 패턴
---

# Attention maps and heatmaps

Read this when the figure shows attention, a similarity matrix, saliency or any grid of values over tokens, patches or an image.

## Why

An attention figure is read by comparison, so every panel shares one colour scale and one colour bar, and the axes name what they index. Two jobs look alike: a mask that shows which positions may attend (a diagram glyph), and measured values (a plot).

## Do

- **A mask, drawn:** `fig.attention({ id, x, y, cell, groups, mask, labels, fills })` with `mask: 'causal' | 'full' | 'block-causal' | 'window' | 'sink'` or your own function; `fills` recolours evicted, recomputed or current tokens. Cells are `<id>-r<i>c<j>`.
- **A matrix with numbers:** `fig.matrix({ rows, cols, cells, fills, diagonal, ellipsis })` (a CLIP similarity matrix, logits, an attention map with entries); `fig.features` for an N by D grid of shades.
- **Patches and what aligns:** `fig.patches({ src, rows, cols, masked })` and `fig.highlight(ids, { cell: [row, col] })`; `fig.distribution` for a softmax or router.
- **Measured values:** a Python plot. `figures plot new --name "Attention" --kind heat` (a table as a heat map) or `--kind slices` (rows by columns of 2D slices on one colour scale); `ap.slices(axes, field, rows, cols)`, `ap.heat_table`, or `ax.imshow` with `ap.cmap('seq')`.
- Overlay on an image: draw the picture, then the map over it at 40 to 60% opacity, resized to the picture's resolution; put the plain picture beside it.
- One compact bar for the figure: `ap.colorbar(mappable, [axes], label=…)` (thin, three ticks, 7 pt, always labelled).
- Use a perceptual map (`ap.cmap('seq')`, viridis, cividis); the accent ramp is for ours, not for a measured quantity.

## Don't

- Use jet or rainbow (`rainbow-colormap` warns), or a colour scale per panel when panels are compared.
- Draw a mask as a hand-placed grid of boxes; the glyph computes it.
- Leave tokens, layers or heads unnamed on the axes.
- Put real attention values on screen without saying where they came from; mark toy data as a stand-in.

## Checklist

- [ ] One colour scale and one bar for panels that are compared.
- [ ] Rows and columns named on the outer cells only.
- [ ] Overlays show the plain picture beside them.
- [ ] Source of the values (model, layer, head, example) is in the reply or caption.
- [ ] `figures plot check` (or `figures check`) shows no ERROR; the print-size PNG was opened.

## Recovery

- A dense heatmap becomes an image in the embedded SVG (listed under `raster`): expected; the PDF stays page-true.
- A colour bar crowds the panel: `where="bottom"` or `shrink=0.6`.
- A glyph on a small panel prints badly: draw it by hand with `fig.grid` and fills, or make the plot at the cell's size (`panel=True`) and place it with `fig.plot`.
