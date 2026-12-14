---
summary: 'A table drawn as a figure: heat tables, benchmark grids, matrices; and when a table stays LaTeX in the manuscript.'
when: A results table should be a figure (shaded, best in bold, ours highlighted), or a request says "table" and you must pick the right tool.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:plot\s+(?:new\b[^\n]*--kind\s+heat\b|kit\s+heat_table\b)|kit\s+(?:matrix|grid)\b)
  kinds:
    - heat
  prompt:
    - table as a figure
    - results table figure
    - heat table
    - heat map table
    - shaded table
    - matrix figure
    - benchmark table figure
  ko:
    - 표 그림
    - 표를 그림으로
    - 히트 테이블
    - 표 히트맵
    - 벤치마크 표 그림
    - 표를 시각화
---

# Tables as figures

Read this when a table of numbers should be a figure, or when "table" could mean the manuscript's LaTeX table.

## Why

A results table in the paper is LaTeX text and belongs to the writing; a heat table is a figure. The figure form earns its place when shading shows the pattern (which model wins on which benchmark) that columns of numbers hide.

## Do

1. Decide: a table the paper cites by number and that readers copy stays LaTeX (ask for the writing skill and the analysis of significance); a figure form is for a pattern to see.
2. `figures plot new --name "<name>" --kind heat`, then `ap.heat_table(ax, M, rows, cols, fmt="{:.1f}", best="max", axis=0, cmap_="seq", vmin=None, vmax=None, highlight_row=None, size=None)`: tinted cells shaded per column (`axis=1` per row), values printed, the best in bold, ours (`highlight_row`) named in the accent's ink.
3. Rows are methods in the paper's order, columns benchmarks; ours last or highlighted; units in the header.
4. In a diagram, a small matrix with entries is `fig.matrix({ rows, cols, cells, fills })` or `fig.grid`; a similarity matrix with a diagonal: `diagonal` colour.
5. Keep it to about 8 columns at 7 pt; beyond that, split the table or move it to the appendix as LaTeX.

```python
p, ax = ap.figure(size="single", height=1.55)
ap.heat_table(ax, M, rows, cols, best="max", highlight_row=4)
p.save()
```

## Don't

- Shade a column whose entries have different units, or compare shades across columns.
- Turn a table whose exact numbers matter into an image only.
- Retype numbers: read them from the Runs or the results file and name the source.
- Use jet, or a hue per row.

## Checklist

- [ ] Best per column in bold; direction ("lower is better") marked where it flips.
- [ ] Ours highlighted, rows in the paper's order.
- [ ] Values legible at print size (7 pt or more).
- [ ] A caption is proposed; the exact table stays available in LaTeX if the paper needs it.

## Recovery

- Some columns where lower is better: `best` is one setting for the whole table, so flip those columns' sign and say so, or draw two tables.
- Too wide for the page: `size="double"`, fewer columns, or two stacked tables.
