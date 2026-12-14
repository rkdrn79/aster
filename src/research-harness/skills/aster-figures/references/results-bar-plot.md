---
summary: 'Results as bars: grouped bars with hatches, error bars, value labels, significance brackets, radar charts.'
when: Comparing methods across datasets or benchmarks with bars, a radar chart, or a plot that needs significance marks.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+plot\s+(?:new\b[^\n]*--kind\s+(?:bars|radar)\b|kit\s+(?:bars|radar|significance|stars)\b)
  kinds:
    - bars
    - radar
  prompt:
    - bar chart for the paper
    - bar plot
    - grouped bars
    - results bar plot
    - bars with error bars
    - significance stars
    - significance brackets
    - radar chart
    - spider chart
    - benchmark bars
  ko:
    - 막대 그래프
    - 막대 차트
    - 바 차트
    - 그룹 막대
    - 유의성 표시
    - 레이더 차트
    - 벤치마크 막대
---

# Results as bars and radar charts

Read this when methods are compared across datasets or benchmarks with bars or a radar chart.

## Why

Bars suit a few methods over a few groups. The published look is ours in the accent, baselines gray with hatches and black edges, error bars, value labels and, when tested, significance brackets with the test named in the caption.

## Do

1. `figures plot new --name "<name>" --kind bars` (or `--kind radar`), swap in the data, `figures plot run`.
2. `ap.bars(ax, values, groups=…, errors=…, ours="Ours", best="max" | "min", stars=[(group, a, b, p)], hatches=True, fmt="{:.1f}", ylim=None, rotate=None)`: `values` is methods by groups (or a dict method to a list over groups); `best` underlines each group's best; `hatches` is `True`, a list or a dict (`""` for none).
3. Significance: `stars` or `ap.significance(ax, pairs, fmt="stars" | "p" | "both")`; `*` p < 0.05, `**` p < 0.01, `***` p < 0.001; `ap.p_text(p)` prints a p-value as papers do. Name the test in the caption.
4. A radar over benchmarks: `ap.radar(ax, categories, values, ours="Ours", rmax=…, reference=…)` in a polar cell (`kind="polar"`), ring values printed, a human or chance level as `reference`.
5. Name the direction in the y label ("FID (lower is better)"); a legend above, `ap.legend(ax, where="above")`.

```python
import aster_plot as ap
p, ax = ap.figure(size="single", height=1.9)
ap.bars(ax, fid, groups=groups, errors=err, ours="Ours", best="min",
        stars=[(1, "Flow matching", "Ours", 0.002)])
ax.set_ylabel("FID (lower is better)")
ap.legend(ax, where="above")
p.save()
```

## Don't

- Draw bars without error bars when the paper has seeds; say when a bar is a single run.
- Mark significance without a test: the caption names it.
- Start a bar axis above zero to exaggerate a gap; if the range must be narrow, say so.
- Use a radar for more than about six categories or three methods.

## Checklist

- [ ] Ours in the accent; baselines gray with hatches; value labels where they fit.
- [ ] Error bars named (std, sem, CI) and the seed count stated.
- [ ] The direction of "better" is in the label.
- [ ] Brackets clear the bars, error bars and value labels (`ap.significance` stacks them).
- [ ] `figures plot check` clean; print-size PNG opened.

## Recovery

- Value labels overlap: `rotate=True`, a smaller `label_size`, or fewer decimals in `fmt`.
- Too many groups for a column: `size="double"`, or split into panels with `ap.panels`.
- A radar's rings are unreadable: `ring_labels=True` prints the values at the clearest angle; fewer rings.
