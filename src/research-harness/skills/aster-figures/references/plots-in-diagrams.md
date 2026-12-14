---
summary: 'Placing a rendered plot inside a diagram cell with fig.plot: sizes, naming, refresh and stale plots.'
when: A diagram (a teaser, a method figure) shows real numbers in one of its cells.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:refresh\b|kit\s+(?:plots?|plotPoint|refreshPlots)\b|plot\s+new\b[^\n]*--size\s+\d+x\d+\s*u)
  prompt:
    - plot inside the diagram
    - plot in a diagram cell
    - fig.plot
    - fig.plots
    - plotpoint
    - embed the plot in the figure
    - schematic beside a plot
    - diagram with a real plot
    - refresh the plots
  ko:
    - 다이어그램 안의 플롯
    - 그림 안에 플롯
    - 플롯을 넣
    - 플롯 삽입
    - 도식 옆에 그래프
---

# Plots inside diagrams

Read this when a diagram cell shows real data, such as a schematic beside two result plots.

## Why

A plot made at its natural size and placed as a vector keeps text at 7 pt and lines at weight. One scaled to fit prints text too small or distorted. The diagram and its plots stay in sync only if each plot is made for its cell and refreshed after a rerun.

## Do

**In a diagram.** A plot that sits in a diagram's cell (a teaser mixing a schematic and data) is
made at that cell's size with `panel=True` (`figures plot new --size 312x216u` does it, or
`ap.figure(size=(w / 144, h / 144), panel=True)`; `labels=None` when the diagram labels the
cells), so the page-width check stays quiet; `p.place(key, (x, y, w, h))` puts a panel at an exact
rectangle in scene units, and cells too small for their labels are laid out by hand rather than
collapsing. The manifest gives each panel's limits for `fig.plotPoint` and the smallest font
(`text.minPt`); dense layers become images only in the embedded SVG, listed under `raster`.
`figures plot run` updates every diagram that embeds the plot.

- _Real numbers_: make the plot with the plot layer (the `data-figures` reference), at the size it is shown
  (`ap.figure(size=(w / 144, h / 144), panel=True)` for a w × h unit cell) and without its own
  panel labels when the diagram labels it. Name it after the drawing, `<drawing>-<part>`
  (`g2-otcfm-flows`), never the drawing's own slug. Place it with `await fig.plot({ id, figure })`
  (`x, y, w, h, fit: 'exact'` for a plot made at that cell; `fit: 'width' | 'height'` scales from
  one side), several with
  `await fig.plots({ id, grid: [1, 3], items: [{ figure }], labels: '(a)' })`, and aim an arrow or
  a label inside with `fig.plotPoint(id, { panel: 'a', data: [x, y] })`. It stays vector in the
  PDF. After the plot is rendered again, run `figures refresh --figure <diagram>` (or rerun the
  diagram's script); `figures check` reports a stale one. `await template('teaser', { plots })`
  sets a schematic beside two plots.

- Make the plot with `figures plot new --name "<drawing>-<part>" --size 312x216u` (`u` is scene units, 144 per inch), which sets `panel=True`.
- Aim an arrow or a label at a spot inside a plot with `fig.plotPoint(id, { panel, data: [x, y] })`; the manifest holds each panel's limits and the smallest font (`text.minPt`).

## Don't

- Name the plot after the drawing's own slug: both would write `<slug>.pdf` and that throws.
- Scale a plot to fit: make it at the cell's size, or make the cell larger (`plot-scale`, `plot-small-text`, `plot-distorted`).
- Leave a stand-in plot (`plot-stand-in`) unmentioned.

## Checklist

- [ ] The plot's size matches the cell; `fit: 'exact'` for a plot made at that cell.
- [ ] Panel labels belong to the diagram when it labels the cells (`labels=None` in the plot).
- [ ] After the plot is rendered again: `figures refresh --figure <diagram>` or rerun the diagram's script.
- [ ] `figures check` reports no `plot-stale`.

## Recovery

- `plot-scale-mismatch` or a warning with both fixes: make the plot at the cell's size the warning names and place it with `fit: 'exact'`, or enlarge the cell.
- The cell is too small for its labels: lay it out by hand (`p.place(key, (x, y, w, h))` puts a panel at an exact rectangle in scene units).
- Dense layers turn into images only in the embedded SVG (listed under `raster`): expected.
