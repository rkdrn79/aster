---
summary: 'Teaser and motivation figures: problem against fix on the same input, illustrative or paper look, generation teasers.'
when: Drawing Figure 1, a teaser, a motivation figure, or "prior work against ours" for the first page of a paper.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:kit\s+(?:examples\s+)?(?:\S*teaser\S*|flow-blueprint|interpolant-planes|coupling-compare|diffusion-teaser)|refs\b[^\n]*--kind\s+(?:teaser|comparison))\b
  kinds:
    - teaser
    - comparison
    - dynamic-teaser
    - flow-teaser
  prompt:
    - teaser
    - teaser figure
    - motivation figure
    - prior work vs ours
    - prior work versus ours
    - before and after figure
    - first-page figure
    - overview illustration
    - problem and fix figure
    - concept illustration
    - generation teaser
    - illustrative style
  ko:
    - 티저
    - 티저 피겨
    - 티저 그림
    - 모티베이션 그림
    - 기존 방법 대비 그림
    - 첫 페이지 그림
    - 개요 일러스트
    - 개념 그림
---

# Teaser and motivation figures

Read this for the first-page figure: a teaser, a motivation figure, or a comparison of prior work with the method.

## Why

A teaser answers one question at a glance: what changes, compared with what came before. In the benchmark, motivation figures and teasers drawn on real data scored among the highest kinds (8.0 to 8.25; complex ones about 7.6), and text-only agents picked the illustrative style for a preference-optimisation teaser on their own.

## Do

1. `figures refs --figure <slug> --for "<the problem and the fix>" --kind teaser` (or `comparison`); name the reference followed in the brief.
2. Pick the kind of figure first, then the look on purpose.
3. Draw the genre, starting from the nearest worked example or template.

**Figures beyond the method.** Pick the kind of figure first; each has its own spine. Each is
drawn in the paper look; the illustrative preset suits only a motivation figure or a teaser drawn
as an illustration; graphite or outline suits a grid of examples.

**Block diagram or illustration.** Method detail (one block, the training graph), an
architecture, a pipeline or a system is a block diagram in the paper look, the default. Only an
overview or teaser you draw as an illustration (what the method changes, compared with what came
before) leaves it, on purpose: `fig.style('illustrative', { panels: ['rose', 'teal'] })` gives
the rounded Nunito font and tinted rounded panels; draw the data (`bubble`, `nn` network glyphs,
photos), long plain arrows between stages, `cycle` for a loop, and the paper's one-line message as
a coloured `callout` on the flow ("maximum likelihood"). To
compare methods put them in side-by-side panels with the same data on both sides
(`panel({ same })` lines them up) so the difference is the only thing that changes (DPO vs RLHF).

- _Motivation or teaser_ (`panel({ same })`, `subcaption`, `card`, `mark`, `chart`, `callout`):
  the problem vs. the fix, or prior work vs. ours, side by side on the same input, with "(a) …"
  and "(b) …" under the panels. Mark each output right or wrong with a line-art check or cross
  (`mark`, `card({ mark })`), highlight the phrase that differs (`card({ highlights })`), and
  add at most one mini chart with the number that makes the point (`chart`: 3–5 bars or two
  lines, ours highlighted, the metric above, no legend). Use a real question, answer and image,
  and put a one-line verdict under each panel ("forgets the start of the context ✗"). Right and
  wrong take the `good` and `bad` colour roles (green and red tints with an ink); they never
  count against the palette.

- _Conceptual illustration_ (the illustrative look, chosen on purpose): `nn` network glyphs,
  `bubble`, `cycle`, `callout`, long plain arrows.

Never emoji. A numbered procedure takes `step` digits or `pipeline({ numbered: true })`; a span
that shares a property takes a `brace` with its label.

- _A row of (a)–(d) panels_ (a generation teaser): `fig.teaserGrid({ id, panels: ['(a) Data',
  …] })` sizes equal panels to the page with the quiet outline and captions, and returns `sizes`
  (labels 16, math 18, dots r 2.5, the highlighted path 2.5 on a 6.75 in page) and each panel's
  `body` and `slots(3)`; pass a panel as the box of `fig.flow` or `fig.density` (its body is used).
  Use those sizes rather than the 7 pt floor; when
  it warns that panels are too narrow, use `rows: 2` or fewer panels.

- Start from the nearest whole script: `figures kit examples diffusion-teaser`, `flow-blueprint`, `interpolant-planes` or `coupling-compare` (`--figure <slug>` fits it to your page); templates `teaser` (a schematic beside two real plots; await it), `flow-teaser` (ODE beside SDE) and `dynamic-teaser` (a 4D reconstruction: space-time volume, model, scene at several times).

## Don't

- Decorate: no robot head for "the model", brain for reasoning, bulb, glow or sparkles, and no emoji.
- Leave stand-ins: a placeholder plot or a made-up question. Use the paper's real example, or say what is a stand-in.
- Draw more than one mini chart, or a legend of icons.
- Compare methods on different inputs: both sides show the same data so the difference is the only thing that changes.

## Checklist

- [ ] One idea readable in five seconds; the contribution is the hero.
- [ ] The same input on both sides; a one-line verdict under each panel.
- [ ] Right and wrong marked with line-art check or cross (`good` and `bad` roles, which do not count against the palette).
- [ ] Look chosen on purpose: illustrative only for a motivation figure or a teaser drawn as an illustration.
- [ ] A caption is proposed in the reply.

## Recovery

- The panels look generic: add the data (real words, a photo, a curve) before adding style.
- The mini chart competes with the hero: cut it to 3 to 5 bars or two lines with ours highlighted and the metric above.
- Panels too narrow for their glyphs: `rows: 2` or fewer panels.
