---
summary: 'Ablation figures: dot-and-whisker rows, bars, heat tables and sweeps, with the full model as the reference.'
when: 'Showing what each component or setting contributes: ablations, effect sizes, hyperparameter sensitivity.'
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+plot\s+(?:kit\s+(?:dots|ramp)\b|new\b[^\n]*--name\s+"?[^"\n]*ablat)
  kinds:
    - ablation
  prompt:
    - ablation figure
    - ablation plot
    - ablation chart
    - ablation graph
    - ablation study figure
    - component ablation plot
    - hyperparameter sensitivity plot
    - sensitivity plot
    - effect sizes figure
  ko:
    - ablation 그래프
    - ablation 그림
    - ablation 플롯
    - 어블레이션 그림
    - 어블레이션 그래프
    - 절제 실험 그래프
    - 민감도 그래프
---

# Ablation figures

Read this when a figure shows what each component, loss term or setting contributes.

## Why

An ablation answers "what does each part buy?" The reader needs the full model as the reference and every variant on the same axis, with spread. Dots on one row per variant, against a reference line, say it fastest.

## Do

1. Get the variants from the plan or the manuscript's ablation table (`figures context`), in the paper's order and names ("w/o reward", "no KL"), and the numbers from the Runs (`ap.load_runs`, `ap.read_metrics`), not retyped.
2. `ap.dots(ax, labels, values, errors=…, ours=0, ref=…, xlabel="win rate (%)")`: one row per label, the reference value as a thin vertical line, the full model as ours in the accent.
3. Bars or heat for two factors: `ap.bars(ax, values, groups=…, best="max")` for a few variants; `ap.heat_table(ax, M, rows, cols, highlight_row=…)` for a grid of two settings; `ap.ramp(n, base=None, light=0.3)` gives n steps of one hue with the full model darkest.
4. A sweep of one hyperparameter is a line plot: `ap.curves`, one panel per setting in `ap.panels`, with a shared y axis.
5. Put it in a multi-panel results figure when the paper has several: `figures plot new --kind results` shows curves, bars, an ablation and a heat table in one panel with one legend.

```python
ap.dots(ax, ["full", "no reward", "no KL", "no warm-up"], [75.1, 66.0, 70.2, 72.9],
        errors=[0.8, 1.1, 0.9, 1.0], ours=0, ref=68.0, xlabel="win rate (%)")
```

## Don't

- Reorder variants from the table, rename them, or omit one that the table has.
- Show differences smaller than the spread as if they were real: draw the error bars and name the seeds.
- Use a different axis range per panel when panels are compared.
- Use a hue per variant: the full model is ours in the accent, the rest gray or one ramp.

## Checklist

- [ ] The full model is the reference (a line or the darkest dot or bar).
- [ ] Each variant appears once, in the paper's order and words.
- [ ] Spread and seed count stated; numbers come from Runs or a results file.
- [ ] One metric and one axis range across compared panels.
- [ ] `figures plot check` clean; print-size PNG opened.

## Recovery

- Labels are long: put the variants on rows (`ap.dots`) rather than rotated tick labels.
- A variant is missing in the Runs: say so in the reply; do not fill it with a plausible number.
- The ablation is a sweep: switch to `ap.curves` with a marked chosen value.
