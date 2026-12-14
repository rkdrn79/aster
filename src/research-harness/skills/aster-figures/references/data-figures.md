---
summary: 'Data figures as Python plots with aster_plot: figures plot new, run, check, preview, kinds, checks before finishing.'
when: A figure shows numbers, samples or shapes of data; the plot script is written, run, checked and previewed.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+plot\b
    - (?:cli\.mjs|aster research)\s+figures\s+kit\s+data\b
  paths:
    - '**/*.plot.py'
    - '**/aster_plot.py'
  prompt:
    - figures plot
    - aster_plot
    - plot script
    - plot.py
    - data figure
    - plot for the paper
    - plot the results for the paper
    - make a plot for the paper
    - results plot
    - results figure
    - matplotlib figure for the paper
    - paper plot
  ko:
    - 플롯 스크립트
    - 데이터 그림
    - 논문용 그래프
    - 논문용 플롯
    - 결과 그래프
    - 그래프 그려
    - 플롯 그려
    - 플롯해
    - 차트 그려
---

# Data figures

Read this whenever you make a plot for the paper: the script, the commands, the checks.

## Why

A plot is a Python script that draws with `aster_plot.py`, which takes the diagrams' presets and accents, the paper's LaTeX face and page widths, and checks the figure at print size when it saves. A plot made any other way misses page-true sizes, vector output and the lint.

## Do

1. Write two lines in the chat (the one comparison a reader must see; where the data comes from). Start from the kind closest to the request, keep its layout and style, swap in the project's data, and say in the reply when toy data still stands in.
2. Run, check, preview; open the PNG, the print-size PNG and the lint PNG; fix, at most three rounds.

Plot when the figure shows numbers, samples or shapes of data: results from Runs, distributions,
sample paths, fields, surfaces. Draw a diagram when it shows modules and how data flows. A plot is
a Python script, `<figures>/src/<slug>.plot.py`, that draws with `aster_plot.py` beside it (numpy
and matplotlib, scipy optional; `figures plot new` and `run` write it). It takes the diagrams'
presets and accents, the paper look's LaTeX face (`ap.use(world)` sets it by default, as the
diagrams do; `look="preset"` keeps the sans) and page widths, and `p.save()` checks the figure and writes
`<slug>.pdf` (vector, page-true), `.svg`, `.embed.svg`, a `.png` preview and `<slug>.plot.json`;
never write those yourself, never `plt.savefig`, never `bbox_inches="tight"`. Plots appear on the
Figures page with their script, and `figures publish` copies a plot's PDF like a diagram's.

```bash
node H/cli.mjs figures plot kit [radar,toy.sinkhorn,3d]   # aster_plot's functions (= figures kit data), or only those
node H/cli.mjs figures plot new --name "Flow paths" --kind trajectories [--size single|double|WxH[in|pt|cm|mm|u]] [--venue icml] [--style graphite --accent blue]
node H/cli.mjs figures plot run --figure <slug>    # finds a Python with numpy and matplotlib (here or on the SSH host)
node H/cli.mjs figures plot check [--figure <slug>]   # the checks at print size; ERRORs must go
node H/cli.mjs figures plot preview --figure <slug>   # PNG, print-size PNG, findings boxed in red
```

Start from the kind closest to the request: each is a finished, checked demo on seeded toy data
(trajectories, teaser, sampling, landscape, field, density, distributions, surface, manifold,
fourd, snapshots3d, trajectories3d, slices, embedding, bars, curves, heat, radar, results, runs,
blank); keep its layout and style, swap in the
project's data, and say in your reply when toy data still stands in. Before plotting, write two
lines in the chat: the one comparison a reader must see, and where the data comes from.

<!-- prettier-ignore -->
```python
import aster_plot as ap
p = ap.panels("ab;cc", size="double", height=2.4, kinds={"c": "3d"}, sharey=["ab"],
              titles={"a": "ODE", "b": "SDE", "c": "Loss surface"}, legend="bottom")
ap.paths(p["a"], ode_paths)   # (n, steps, 2): thin paths fading toward the end, start and end dots
ap.surface(p["c"], X, Y, Z, path=run, f=loss)
p.legend()                    # one legend for the figure, in its own cell
p.save()
```

- **Results:** `ap.bars` (ours in the accent, baselines gray with hatches and black edges, error
  bars, value labels, `best=`, `hatches=` a list or dict, `stars=[(group, a, b, p)]` for
  significance brackets: * p < 0.05, ** < 0.01, *** < 0.001, the test named in the caption),
  `ap.curves` (mean ± std over seeds, ours drawn last), `ap.heat_table` (shaded per column, the
  best in bold), `ap.radar` (a `polar` cell, ring values printed, `reference=` for a human level),
  `ap.dots` (ablations against a reference). Runs: `ap.load_runs(ap.here({name: [metrics.jsonl, …]}), metric, split="val")`.

**Check the plot like a diagram.** After every edit run `figures plot run`, `figures plot check`
and `figures plot preview`, open the PNG, the print-size PNG and the lint PNG, and fix, at most
three rounds. Before you finish:

- the page is a column width (3.25 or 6.75 in, or the venue's) and a double-column plot stays
  2.8 in tall or less unless the person sized it;
- no ERROR from `figures plot check`; each warning fixed or explained in your reply
  (`hidden-text` / `hidden-curve`: something sits under a fill or a thicker line);
- text 7–9 pt in the print-size PNG, nothing overlapping, the legend off the data (above, in a
  legend cell, or `ap.label_lines` at the line ends);
- ours in the accent (a world's `a`) and nothing else in it; in a world the one compared
  baseline in the given hue (`d`), other baselines gray; four hues at most; `good` and `bad` only for right and wrong; perceptual colour maps (`ap.cmap`,
  viridis, cividis), never jet or rainbow;
- axes labelled with units, 3–6 ticks each, no title (the caption says it), 3D without panes;
- the data itself (densities, samples, paths), not a box naming it; one point per figure, and a
  proposed caption in your reply.

## Don't

- Write the `.pdf`, `.svg`, `.png` or `.plot.json` yourself, call `plt.savefig`, or use `bbox_inches="tight"`.
- Make separate images side by side: many plots are one `ap.panels` layout.
- Retype numbers that live in Runs; read them (`ap.load_runs`, `ap.read_metrics`) and name the source.
- Give a plot a title; the caption says it.

## Checklist

- [ ] The script is `<figures>/src/<slug>.plot.py` and ends with `p.save()`.
- [ ] `figures plot check` has no ERROR (`off-page`, `tiny-text`); each warning fixed or explained.
- [ ] A caption is proposed in the reply.

## Recovery

- No Python with numpy and matplotlib: the error lists what it tried; `python3 -m pip install --user numpy matplotlib`, or point `ASTER_PLOT_PYTHON` at one (on an SSH host, in that host's shell profile); `figures plot run --python <path>` forces one.
- `hidden-text` or `hidden-curve`: something sits under a fill or a thicker line; draw it on top.
