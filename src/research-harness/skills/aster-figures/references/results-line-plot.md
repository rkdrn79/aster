---
summary: 'Results as lines: accuracy or loss against a swept variable, mean and spread over seeds, scaling plots, direct labels.'
when: Plotting a metric against budget, scale, shots, context length or any swept variable, with ours against baselines.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+plot\s+(?:new\b[^\n]*--kind\s+(?:curves|results)\b|kit\s+(?:curves|label_lines|inset)\b)
  kinds:
    - curves
    - results
  prompt:
    - line plot for the paper
    - line chart for the paper
    - line graph for the paper
    - scaling plot
    - scaling law figure
    - plot accuracy against
    - performance vs budget
    - mean and std over seeds
    - error bars across seeds
    - plot ours against baselines
    - win rate vs steps
  ko:
    - 라인 플롯
    - 꺾은선 그래프
    - 스케일링 그래프
    - 시드 평균 그래프
    - 베이스라인과 비교 그래프
    - 논문용 선 그래프
---

# Results as line plots

Read this when a metric is plotted against a swept variable and the paper compares methods.

## Why

A line plot makes one comparison visible: ours against the baselines across a variable. Ours drawn last in the accent, baselines in gray, and a band over seeds are what published results look like; the rest is noise.

## Do

1. `figures plot new --name "<name>" --kind curves` (mean ± std with an inset zoom) or `--kind results` (several plots in one panel with one legend); then swap in the data.
2. `ap.curves(ax, x, runs, ours="Ours", band="std", smooth=0, markers=False, styles=None)`: `runs` is a dict method to array `(seeds, len(x))` (or one curve); `band` is `std`, `sem`, `minmax` or `None`; ours is drawn last and a bit heavier.
3. Direct labels beat a legend: `ap.label_lines(ax)` at the line ends, else `ap.legend(ax, where="above")`. A zoom: `p.inset(ax, bounds=…, xlim=…, ylim=…)`.
4. Several methods that are not baselines each take a hue: `ap.series(n, ours=i, hues=True)` (up to four, a gray for a fifth).
5. Axes: units in labels ("training step (k)", "accuracy (%)"), direction when it helps ("lower is better"), 3 to 6 ticks, log scale for scaling laws, one y range across compared panels.

```python
import aster_plot as ap
p, ax = ap.figure(size="single", height=1.9)
ap.curves(ax, steps, runs, ours="Ours", smooth=5)
ax.set_xlabel("training step (k)")
ax.set_ylabel("validation loss")
ap.legend(ax, where="above")
p.save()
```

## Don't

- Draw a band from one seed, or hide the number of seeds: say it, and whether the band is std or sem, in the caption.
- Smooth without saying so, or smooth ours more than the baselines.
- Use grays told apart only by dashes for compared methods.
- Truncate an axis to inflate a gap; if the range must be narrow, say so.

## Checklist

- [ ] Ours in the accent and drawn last; baselines gray; at most four hues.
- [ ] Spread named (std, sem, min-max) and seeds counted.
- [ ] Legend off the data; labels with units; no title.
- [ ] Numbers read from the Runs or a results file, not retyped.
- [ ] `figures plot check` clean; print-size PNG opened.

## Recovery

- `legend-covers-data`: `ap.legend(ax, where="above")`, or direct labels.
- `crowded-ticks`: fewer ticks, or `p.xlabel` once under shared panels.
- Lines overlap at the end: `ap.label_lines` spreads labels so none overlap.
