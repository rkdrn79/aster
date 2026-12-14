---
summary: Computed distributions, flows, fields, loss surfaces, manifolds and 4D scenes drawn inside a diagram.
when: The idea is a distribution, a sampling process, an optimisation or a geometry, and the figure should draw it, not name it.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+kit\s+(?:science|schematic|plots|density|flow|surface3d|manifold|scene3d|spacetime)\b
  prompt:
    - flow matching figure
    - density figure
    - probability path
    - sample paths
    - loss landscape
    - loss surface figure
    - manifold figure
    - trajectory figure
    - spacetime volume
    - state graph figure
  ko:
    - 밀도 그림
    - 플로우 매칭 그림
    - 확률 경로
    - 샘플 경로
    - 손실 지형
    - 다양체 그림
    - 궤적 그림
---

# Distributions, trajectories and geometry in a diagram

Read this when the idea is a distribution, a sampling process, an optimisation or a geometry that a diagram should draw.

## Why

Hand-placed circles and lines fake distributions. The glyphs compute what they show from seeded math, so reruns match. On a small panel a computed glyph can break: check the preview, and fall back to a plot placed with `fig.plot`, never a box that names the idea.

## Do

When the idea is a distribution, a sampling process or an optimisation, draw it, not a box that
names it (`figures kit science`, `figures kit plots`). The glyphs compute what they show, so keep
their seeds fixed and reruns match.

- _Densities and flows_: Distributions and trajectories are computed, never drawn as stacked circles
  or hand-placed lines: `fig.density` draws a real density as filled contour bands (thin unfilled
  lines for an intermediate p_t), `fig.flow` computes p_t, the sample paths (the marginal ODE, an
  SDE, OT or independent pairs) and the velocity between two distributions; for real data or a shape
  beyond the presets, plot it in Python and place it with `fig.plot`.
  `fig.density({ id, dist, style: 'filled' | 'line' }, box)`: presets gaussian, mix8, moons, rings,
  spiral, checkerboard, banana, data (two modes and a neck), blob; `{ mean, cov }` a full-covariance
  Gaussian, `{ components }` a mixture, `{ points }` a KDE.
  `fig.flow({ from, to, coupling, paths, snapshots }, box)` draws the published look by default:
  noise left, data right as filled bands, p_t between as thin contours, 40 thin translucent paths
  and one bold example (`coupling: 'marginal'` curved ODE paths, `'ot'` or `'independent'` straight
  pairs; `sde: 0.2` jagged paths with the same p_t); `velocity: true` adds u_t^θ along the example,
  `{ compare: true }` u_t(x) against u_t^θ(x) (a training panel);
  `pictures: { x0: 'noise', x1: 'dog' | 'data/<figure>/x.png' }` adds X_0 / X_1 thumbnails.
  `layout: 'overlay'` (both centred: moons inside 8 Gaussians, I-CFM against OT-CFM), `'strip'` (p_t
  in a row of panels), `'planes'` (p_t on planes along a time axis, the paths passing through:
  interpolant and diffusion teasers, ODE beside SDE with one seed). A flow-matching blueprint is
  four `fig.flow` calls with one `from` and `to` on `teaserGrid` panels; start from
  `figures kit examples flow-blueprint` (or `interpolant-planes`, `coupling-compare`). `density2d`,
  `snapshots` and `pathDensity` are older names drawn the same way;
  `pathDensity({ layout: 'band' })` draws 1D conditional bands (`profiles: 6` as curves in rows). `flowPaths` joins two densities in
  boxes of their own; `trajectories` draws 1D paths between two profiles, ODE beside SDE.
- _Scores and velocities_: `field({ kind: 'score', of })`, `field({ kind: 'flow', from, to, t })`.
- _Optimisation_: `surface3d` with `paths: [{ from, lr, momentum }]` (descent computed on the
  surface) beside its `view: 'top'` contour map: `template('loss-landscape')`.
- _Representation geometry_: `manifold` (a Swiss roll; `paths` geodesic vs chord), `sphere`
  (geodesics on a hypersphere).
- _Concept geometry and state graphs_ (`figures kit schematic`): `curveManifold` draws a data
  manifold as a curve in 2D with offset `shells`, points `on` and `off` it, a `tangent` and
  `projections`; `ellipse` a rotated blob or a covariance's sigma rings (`cov`); `curve` an arc or
  an S for what moves along a curve; `loop` a self-transition. A state graph (an HMM, a Markov
  chain): states as `node` or ellipse `box`, one `curve` per transition (opposite pairs bend
  apart), a `loop` per self-transition, labels a few characters each. Connectors between boxes
  stay horizontal and vertical.
- _Time and dynamic scenes (4D)_: `spacetime` stacks a video's frames along t with object
  `tracks` threading them; `scene3d` draws boxes, spheres and point clouds that move along a
  `path` (or `to` with `arc`), with fading trails, `ghosts` and camera frustums (NeRF, 3DGS:
  the input views and a novel view); `snapshots3d` shows that scene at several times on one
  camera; `tesseract` is the 4D hypercube. Key any time colour with one `timebar` (every
  time-coloured glyph shares its gray → accent rule). Start from `template('dynamic-teaser')`.

Check before you finish: in a quiet preset one accent for the data or the method, priors, noise
and baselines gray; in a world the input or prior (`d`), the output (`b`) and ours (`a`) one hue
each, the one baseline ours is compared with in `d`, several baselines gray (`science-hues`); plots take the same palette (`ap.use(world)`: `ap.series` gives its hues, ours
first, then the given baseline; `ap.cmap('world' | 'div' | 'surface')`); six contour levels (the default) or fewer on small densities; 40–120 samples and dozens of thin paths with one example; dots r 1.5 or more;
a mesh of 14–20 cells a side; plots at their natural size (`plot-small-text`, `plot-scale`,
`plot-distorted`) and no stand-in left (`plot-stand-in`); math at 7 pt or more at print
(`small-math`). Paths, contours and meshes may slant;
arrows between items stay horizontal and vertical.

## Don't

- Draw densities or trajectories by hand as stacked circles or lines.
- Use more than six contour levels on a small density, or only a few paths: dozens of thin ones plus one example.
- Tell methods apart only by dashes: each takes its own hue (the check allows the accent and three others).

## Checklist

- [ ] Quiet preset: one accent for the data or method, priors, noise and baselines gray; a world: input `d`, output `b`, ours `a`.
- [ ] Dots r 1.5 or more; mesh of 14 to 20 cells a side; 40 to 120 samples.
- [ ] Plots at natural size (`plot-small-text`, `plot-scale`, `plot-distorted`), no stand-in left (`plot-stand-in`); math 7 pt or more.

## Recovery

- A glyph looks wrong on a small panel (band glyphs, `fig.flow`): make the plot with the plot layer at the cell's size (`panel=True`) and place it with `fig.plot`.
- A 4D scene is cluttered: one `timebar`, fewer snapshots, or start from `template('dynamic-teaser')`.
