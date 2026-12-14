---
summary: 'Training curves from Runs: loss or metric against step from metrics.jsonl, seeds, smoothing, train against validation.'
when: Plotting loss or a metric over training from the project's Runs, for the paper or an appendix.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+plot\s+(?:new\b[^\n]*--kind\s+runs\b|kit\s+(?:load_runs|read_metrics)\b)
  kinds:
    - runs
    - curves
  prompt:
    - plot the loss curves
    - plot the training curves
    - training curves figure
    - learning curve figure
    - plot the runs
    - curves from runs
    - train vs val curves
    - plot the validation curve
    - plot the training loss
  ko:
    - 학습 곡선 그려
    - 학습 곡선 그래프
    - 로스 커브 그려
    - 손실 곡선 그래프
    - 러닝 커브 그려
    - 학습 그래프
    - 런 곡선
---

# Training curves from Runs

Read this when you plot loss or a metric over training from the project's recorded Runs.

## Why

Aster records each Run's metrics as `metrics.jsonl`, so a training-curve figure can read them directly and stay in step with the Runs the paper cites. That keeps numbers traceable; retyped values do not.

## Do

1. `node H/cli.mjs run list` lists the Runs and `run show <experiment>/<run>` one of them; each Run's metrics are `<record root>/experiments/<experiment>/runs/<run id>/metrics.jsonl`.
2. `figures plot new --name "<name>" --kind runs`, then edit `RUNS` (method to one `metrics.jsonl` per seed, paths relative to the script) and `METRIC`, `SPLIT`.
3. `x, runs = ap.load_runs(ap.here(RUNS), METRIC, split=SPLIT)` puts several seeds on one step grid; `ap.read_metrics(path, metric, split=None, step="step")` reads one file.
4. `ap.curves(ax, x / 1000, runs, ours="Ours")` draws mean ± std with ours last in the accent; `smooth=` smooths and must be named in the caption.
5. Train against validation: two panels sharing x with `ap.panels("ab", sharex=True)`; a zoom on the tail with `p.inset`.

```python
RUNS = {"Baseline": ["../../experiments/baseline/runs/RUN-ID-1/metrics.jsonl"],
        "Ours": ["../../experiments/ours/runs/RUN-ID-2/metrics.jsonl"]}
x, runs = ap.load_runs(ap.here(RUNS), "loss", split="val")
```

## Don't

- Mix splits (train and val) on one curve, or runs with different step grids without saying so.
- Plot a diverged or failed Run as if it were a result; exclude it and say which.
- Retype numbers from a log; read `metrics.jsonl`.
- Smooth silently, or smooth ours more than the baselines.

## Checklist

- [ ] Seeds per method counted and stated; the band is std unless the caption says otherwise.
- [ ] One split per curve; x axis in steps (k) or epochs, labelled.
- [ ] Ours drawn last in the accent; baselines gray.
- [ ] The Runs used are named in the reply so the figure stays traceable.
- [ ] `figures plot check` clean.

## Recovery

- `ap.load_runs` finds no metric: check the metric key and `split` in `metrics.jsonl`; `step` defaults to `"step"`.
- Runs have different lengths: `n=` controls the common grid (default 200 points); truncate to the shortest and say so.
- A run is still going: plot what exists, mark it as partial, and re-run the plot later.
