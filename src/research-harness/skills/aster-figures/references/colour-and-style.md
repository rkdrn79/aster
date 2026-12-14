---
summary: Colour by meaning, the world and preset palettes, accent rules, trained and frozen marks; no colour by component type.
when: Choosing a style or palette, colouring parts, or when a figure looks generated or rainbow.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:new\b[^\n]*--style|kit\s+(?:colou?rs|design)\b|plot\s+style\b)
  prompt:
    - figure style
    - figure palette
    - figure colours
    - figure colors
    - colour by meaning
    - color by meaning
    - figure looks ai-generated
    - pastel boxes
    - rainbow colours
    - figure accent
    - palette for the figure
  ko:
    - 그림 색
    - 피규어 색
    - 색상 팔레트
    - 그림 스타일
    - ai가 그린 것 같
    - 파스텔
    - 색 의미
---

# Colour and style

Read this when you pick a style or palette, colour parts, or the figure looks generated or rainbow.

## Why

Reviewers read colour as meaning. Colour by component type (every Linear pink, every norm beige) and pastel fills outlined in a darker shade of themselves are what make a figure look machine-made. In 16 published figures the contribution, when emphasised, was 2 to 6 times a normal part and its colour appeared nowhere else; most used ink lines, white or pale fills and three hues or fewer. The target is a human-drawn look for AI and ML papers. Colour-blind or grayscale checks are not a goal, so do not dull a palette for them.

## Do

**Style.** The prompt says who chose the style: keep the person's choice; when Aster's default
applies, pick the palette by the paper's world. Each figure has one palette, kept on its page:
`fig.style(name, { accent })`; `figures kit colors` shows them. The palette only supplies the
hues: what makes a figure look generated is colour by component type (every Linear pink, every
norm beige, four or five pastels at one weight, each outlined in a darker shade of itself). In
16 published figures (round 17) the contribution, when emphasised, is 2 to 6 times a normal part
and its colour appears nowhere else; most use ink lines, white or pale fills and three hues or
fewer, each with one meaning. So declare the design (`figures kit design`) and let save() paint it.

- Method, overview and teaser figures take the world of the paper: `vision` (3D, NeRF, Gaussian
  splatting, video, perception, vision-language; photos and renders beside it), `generative`
  (diffusion, flow matching, image, video and audio generation), `language` (language models,
  reasoning, alignment, LLM agents), `robotics` (robots, embodied agents, RL, world models),
  `training` (optimisation, loss landscapes, training dynamics, scaling) or `systems`
  (efficiency, hardware, memory, parallelism, serving, data pipelines). Role names still work:
  `color: 'input'` or `'data'` (d, what is given), `'model'` (c, the machinery), `'output'` (b,
  what the method makes), `'a'` (ours, the paper's part), `'frozen'` (icy gray); with a declared
  design (`fig.focus`), save() keeps the accent for the focus, a pale hue for the one
  `fig.colourBy` dimension, and turns every other role colour into ink on white. Parts:
  `-strong`, `-ink` (a key phrase), `-solid` (a ray, a marker), `-stroke`, and `-light`/`-dark`
  for the lit and turned faces of a 3D shape (one hue, never a glow). Text stays ink; arrows ink
  unless the arrow is the thing (a ray in `d-solid`, the gradient flow in `a-ink`).

- **The palette rule** (Aster's prompt says the same). Colour by meaning: ink on white for every
  part, one accent for the paper's contribution alone (`fig.focus([...ids])`), and at most one more
  colour, only for one declared dimension (`fig.colourBy('stream' | 'modality' | 'trainable', {
  value: ids })`); published figures use three hues or fewer and the contribution's accent appears
  nowhere else. Never colour by component type (no hue per module, no pastel per stage), never a
  pastel fill outlined in a darker shade of its own hue (a neutral thin line or none), never one hue
  for two meanings; worlds, presets and templates still pick the hues, and save() maps them to this.
  Panels are never cards: sub-figures sit apart in whitespace, a group (`fig.panel`) is a thin
  square neutral line, and only a declared region (the focus's or a dimension's) takes a pale tint.
  Text stays ink; arrows stay gray or ink, the focus's own path in the accent.

- A single accent is right only for a minimal figure: a plot or a small diagram with one thing
  to point at (graphite, slate, outline, tonal; ours vs. given in blue-amber, kinds in
  categorical, no hue in print-mono). The same role names work there (gray and the accent).

- One colour scheme by role (the palette rule in `colour-and-style`; a legend only as it says): trained modules in the accent (in a world, each
  trained module type its own hue, ours in `a`), frozen modules gray (`frozen`);
  `trainable(id)` and `frozen(id)` only when the figure mixes trained and frozen parts: in the
  paper look they write "trainable" and "frozen" in small muted words on the module's corner (one
  "frozen" on a frozen group's panel covers its modules); the flame and snowflake signs belong to
  the illustrative look, never emoji. EMA copies are gray with no mark (they are not frozen); a
  module frozen in one stage and trained in another gets a note under the loss. When everything trains, the accent marks only the contribution.
  Predictions tinted (`predicted: true`), targets gray.

Presets: `graphite`, `slate`, `outline`, `blue-amber`, `sage-butter`, `tonal`, `print-mono`, `categorical`, `illustrative`; worlds: `vision`, `generative`, `language`, `robotics`, `training`, `systems`. `figures kit colors` prints each with hex values and rules; `figures new --style <name>` sets one, `fig.style(name, { accent })` changes it, `figures plot style` shows the colours plots take.

## Don't

- Colour by component type, or use one hue for two meanings.
- Outline a pastel fill in a darker shade of its own hue; use a neutral thin line or none.
- Make panels cards, add a legend nobody needs, or use a violet default or library default colours.
- Colour every arrow or every box.

## Checklist

- [ ] The person's style choice is kept; otherwise the palette follows the paper's world.
- [ ] Ink on white for parts; one accent for the contribution; at most one more colour for one declared dimension.
- [ ] The same meaning has the same colour everywhere; predictions tinted, targets gray.
- [ ] Plots use the same palette (`ap.use(world)`), ours first.

## Recovery

- A warning says the figure looks generated: fix the named cause (vivid outlines in the fill's hue, one pastel step for every hue, library colours, red off a red loss, hairline arrows, boxes over 60% empty, one tint behind everything).
- The accent hides in the base (blue on slate): use a warm accent on slate; any swatch or `#hex` works.
- A monotone-figure note on a minimal figure: allowed on purpose with `fig.allow('monotone-figure')`.
