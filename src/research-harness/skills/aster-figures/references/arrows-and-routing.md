---
summary: 'Strict orthogonal arrows: straight or one elbow, routing, roles and weights, arrow labels, allowed exceptions.'
when: Drawing or fixing arrows, skips, forks, merges or return paths, or when a lint finding mentions an arrow, a bend or a detour.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+kit\s+(?:arrows?|arrow|skip|fork|merge|lanes|zoom|bus|rails|allow)\b
  prompt:
    - arrow in the figure
    - arrow routing
    - elbow arrow
    - right-angle arrow
    - orthogonal arrows
    - diagonal arrow
    - skip connection arrow
    - return path
    - arrow label
    - arrow over text
    - arrow through a box
    - long detour
  ko:
    - 화살표 경로
    - 화살표가 겹
    - 화살표가 교차
    - 직각 화살표
    - 엘보 화살표
    - 대각선 화살표
    - 스킵 화살표
---

# Arrows and routing

Read this when an arrow, a return path, a fork or a merge is drawn or flagged.

## Why

Hand-drawn figures in AI papers use arrows that run only horizontally and vertically; slanted or wandering arrows are the quickest sign of a generated figure. The kit routes arrows for you if the shapes sit on a grid and leave room.

## Do

- Arrows run only horizontally and vertically: straight where two shapes share a row or column,
  else one sharp elbow (two at most) that the kit routes around other boxes; never slanted
  (`allowDiagonal: true` only when the slant means something, `curve` for loops in
  illustrations). Residuals are `skip`, one-to-many `fork`, many-to-one `merge`; a junction's `at`
  is where its dot goes. Boxes sit on an 8-unit grid; rows and columns line up exactly and are
  evenly spaced; `measure` sizes things before you place them.

- Weight follows the contribution: ordinary flow is the default `data` arrow (gray);
  `role: 'main'` (ink) is chosen on purpose for the paper's contribution path, not
  automatically the data or residual path (in DiT the conditioning is the contribution); `side`
  for side inputs, `aux` for EMA and stop-grad (dashed). In the paper look every role is one
  0.75 pt line with small heads; the preset's own look draws data at 1 pt, main at 1.25 pt.

**Arrows and labels.** Leave 16 units (8 pt) or more between the shapes an arrow joins (the kit
shortens the end gaps of close shapes so a shaft remains). An arrow label wider than its run
places itself (`labelPosition: 'auto'`: the other side, along the run, past an end, or broken onto
two lines); `labelPosition: 'above' | 'below' | 'head' | 'tail'` picks a place, `labelOffset`
moves it by hand. Arrow and lane labels of several
words print as plain words ("New Task", "Env Feedback\nExecution Errors"); math stays TeX (x_t,
`$…$`, a lone symbol). `fromAt: { y: 0.3 }` is a share of the side as well as a coordinate, and
picks the left or right side. A deliberate long return path takes `fig.allow('many-bends',
[id])`; a figure that is one colour on purpose, `fig.allow('monotone-figure')`. `fig.allow` takes
only the rules `figures kit allow` lists; for the others (text-over-shape, small-glyph, stub-arrow)
it prints how to fix them. A colour that is data (a pixel's colour, a rendered value) is
`box({ fill: '#hex', swatch: true })`; `image({ …, icon: true })` keeps a picture small on purpose.

- Route a return path with `arrow({ from, to, role: 'grad', route: 'under' })` (or `'over'`): out of the source's bottom, level in the nearest clear band, into the target's bottom; never round the figure. Other routes: `'straight'`, `'hv'`, `'vh'`; `via` gives corner points; `points` an absolute path that stays bound.
- Sources and targets may be ids, `[ids]` (a group), `[x, y]`, or `{ on: lineId, at | x | y }` (a branch with a junction dot; `at: 'auto'` makes it straight).
- A junction's `at` is a share of the line as drawn; a point on a head moves to its base.
- Use `fig.lanes` for a pair of opposite arrows (q / p_θ), `fig.zoom` to connect a box to its detail panel, and `fork({ roles })` to style each branch.
- Use `fig.ellipsis` for ⋯; point an arrow at a group with `to: [ids]` or `fig.group`; `fromAt: { y }` leaves a tall box at one height.
- A label wider than its short arrow (P(camera) on a 60-unit run) becomes its own input: a text beside the arrow and a short arrow joining it (`to: { on: '<arrow>', at: 'auto' }`).
- Heads: `triangle` (default), `arrow`, `chevron`, `bar`, `dot`, `circle`, `none`; `heads: 'both'` for two ends. A dashed link needs 40 or more units or it prints solid.

## Don't

- Draw a diagonal; `allowDiagonal: true` only when the slant means something, and use `curve` for loops in illustrations.
- Colour every arrow: two or three coloured roles read hand-made.
- Run an arrow through a box, along a shape's edge, or across more than half the page; `figures check` reports `arrow-through`, `long-return`, `many-bends`, `stub-arrow` and `label-on-head`.
- Silence a finding you could fix: `fig.allow` is for a choice defended in the reply.

## Checklist

- [ ] Every arrow is straight or one elbow (two at most), bound at both ends.
- [ ] 16 units or more between the shapes an arrow joins.
- [ ] Arrow weight follows the contribution; roles name what flows.
- [ ] No label sits on a head or over another item.
- [ ] A long return path has an explicit allowance and a reason.

## Recovery

- An arrow takes a long detour: move the shapes onto one row or column, or give it `route: 'under'` and end it on the nearest part it updates.
- A gradient or feedback arrow lands on a region, not a module: end it on the module whose parameters it updates (`grad-target`).
- Boxes a few units off a row or column are an ERROR when an arrow joins them: align them exactly.
