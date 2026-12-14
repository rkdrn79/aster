---
summary: 'Science plots in Python: toy maths, flow and sample paths, fields, densities, 3D and 4D surfaces, optimiser paths.'
when: The plot shows a distribution, a sampling or optimisation process, a field, a surface, a manifold or high-dimensional data.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+plot\s+(?:new\b[^\n]*--kind\s+(?:trajectories|teaser|sampling|landscape|field|density|distributions|surface|manifold|fourd|snapshots3d|trajectories3d|slices|embedding)|kit\s+(?:toy|3d|science)\b)
  kinds:
    - trajectories
    - sampling
    - landscape
    - field
    - density
    - distributions
    - surface
    - manifold
    - fourd
    - snapshots3d
    - trajectories3d
    - slices
  prompt:
    - optimizer paths
    - optimiser paths
    - toy loss
    - loss landscape plot
    - flow paths plot
    - ode and sde paths
    - vector field plot
    - 2d density plot
    - loss surface plot
  ko:
    - 옵티마이저 경로
    - 손실 지형 그래프
    - 벡터장 그래프
    - 샘플 경로 그래프
    - 밀도 그래프
    - 3d 손실 곡면
---

# Science plots

Read this when the plot is a distribution, a process or a geometry rather than a results table.

## Why

These plots compute what they show from seeded toy math or your logged data, so reruns match. The starters (`figures plot new --kind <kind>`) are finished, checked demos: keep the layout and style, swap in the data.

## Do

**Plots in these figures.** `figures kit data` opens with a find-by-task index: optimiser paths
on a toy loss are `ap.toy.fn(name)` (`sharp-flat` is Sophia's) and `ap.toy.optimize(f, start,
method)` (gd, sign, adam with `betas=(0, 0)` for Adam without averages, diag-newton for
per-coordinate Newton, sophia…). Compare methods each in its own hue: the check allows the
accent and three other hues, so `ap.series(n, ours=i, hues=True)` for up to four and a gray for a
fifth (`ap.surface(styles={name: {'color': …}})` on a surface); never grays told apart only by
dashes. Make a 3D surface the hero of its panel and let `ap.view3d` pick the view. A plot made
with `panel=True` and placed with `fig.plot({ figure, w, h })` is rendered at that cell's size.

- **Toy maths** instead of your own (seeded, exact; `figures plot kit toy`): `ap.toy.mix` mixtures
  and `ap.toy.flow(dst, source=src, schedule="linear"|"trig", gamma=, coupling=)` with their exact
  `bridge_velocity` / `bridge_score` / `bridge_density`; `ap.toy.couple(x0, x1, "ot"|"minibatch"|
  "sinkhorn"|"independent")`, `assignment`, `sinkhorn`, `pair_flow` (what CFM learns from pairs);
  `ap.toy.sample(data, "ode"|"sde"|"ddim"|"ddpm", process="vp"|"ve", label=, guidance=)`;
  `ap.toy.integrate` (RK4) and `euler_maruyama`; `ap.toy.fn("rosenbrock"|…|"sharp-flat")` with
  exact `grad` / `hess`, and `ap.toy.optimize(fn, start, "sgd"|"momentum"|"adam"|"sign"|"lion"|
  "newton"|"diag-newton"|"sophia", cautious=)`. `ap.band` draws a conditional path mean ± k sd.
- **Trajectories and flows:** `ap.paths` for many samples over the target density in light gray
  (`ap.density(ax, data, color=ap.color("muted"), lines=False)`); `ap.path` for one path that
  matters (`arrows=`, `cmap_="seq"` to colour by time). ODE vs SDE, or straight vs curved, take the
  same samples and limits side by side (`sharex=True, sharey=True`). `ap.toy.flow(means, std,
  kind="ode"|"straight"|"sde")` gives exact paths for a toy mixture.
- **Generation teasers:** `ap.flow_strip` (2D snapshots along t joined by sample paths, gray noise
  turning into the accent) or `ap.sampling_1d` (paths over t with density profiles at the
  snapshots, "noise" and "data" at the ends).
- **Fields:** `ap.field` as equal-length arrows (direction) or streamlines toned by speed; mark
  the modes or fixed points. Landscapes: `ap.landscape` (light gray, low is darker) with the
  optimisers' `ap.path`s, ours in the accent.
- **2D densities:** `ap.density` draws highest-density contours (the regions holding 50/80/95% of
  the mass), fills darker inward; compare the data (gray, filled) with a model (accent, outlined).
  `ap.mixture` for fitted Gaussians, `ap.joint` (a `joint` cell) for marginals.
- **1D distributions:** `ap.densities`, `ap.hist` (shared bins), `ap.violin`, `ap.box` (points
  beside), `ap.ecdf`, `ap.ridgeline` (one per step or class, an accent ramp, labels at the left).
- **3D** only when the third dimension is the point: `ap.surface(ax, X, Y, Z, paths={name: run},
  f=f, ours="Ours", contours=10)` (lit light-gray faces, rasterized; paths, level lines and wire
  are dashed or left out where the surface hides them), then `ap.view3d(ax)` to pick the view
  that shows the paths, `ap.label3d(ax, xyz, "start", marker=…)` for points; a top view beside it
  when the route matters; `ap.cloud`, `ap.swiss_roll_surface`, `ap.sphere(geodesics=…)`. 3D cells
  come clean (`ap.clean3d(labels=…)`: no panes, grid or ticks, names along the front edges).
- **4D** (a fourth variable, or 3D over time): `ap.cloud4d` / `ap.surface4d` colour 3D points or a
  surface by the fourth variable (`size_by=` adds a fifth as marker area) with a compact colour
  bar (`ap.colorbar(mappable, ax, label=…)`: thin, three ticks, 7 pt, always labelled); a
  perceptual map (viridis, cividis, `ap.cmap("seq")`), never the accent ramp for a measured
  quantity. Over time: `ap.snapshots3d` (one 3D cell per t in one shared box, view and limits,
  "t = …" above each), `ap.trajectories3d` (paths coloured by time with a time bar) and
  `ap.trails` (moving points with a fading recent past, 2D or 3D). A field over space and time:
  `ap.slices` (rows of z-slices × columns of t on one colour scale, one bar, rows and columns
  named on the outer cells). High-dimensional data: `ap.embedding` (PCA here, or your t-SNE/UMAP
  coordinates; by class, or by time with a bar; axes named "PC1 (41%)") and `ap.parallel`
  (parallel coordinates, `log=` for rates, the best runs drawn on top).

- Kinds: `trajectories`, `teaser`, `sampling`, `landscape`, `field`, `density`, `distributions`, `surface`, `manifold`, `fourd`, `snapshots3d`, `trajectories3d`, `slices`, `embedding`.

## Don't

- Use jet or rainbow, or the accent ramp for a measured quantity (a perceptual map: viridis, cividis, `ap.cmap("seq")`).
- Tell methods apart by dashes alone: each takes its own hue (`ap.series(n, ours=i, hues=True)`, up to four hues and a gray for a fifth).

## Checklist

- [ ] Seeds fixed; toy data named as such in the reply.
- [ ] ODE against SDE (or straight against curved) share samples and limits (`sharex=True, sharey=True`).
- [ ] 3D without panes, grid or ticks (`ap.clean3d`), view chosen by `ap.view3d`.
- [ ] Colour bars thin, three ticks, 7 pt, labelled.

## Recovery

- A path hides behind a surface: `ap.view3d(ax)` picks the view that hides the least.
- A function is unknown: `figures plot kit <name>` prints its options; `figures plot kit toy` lists the toy maths.
