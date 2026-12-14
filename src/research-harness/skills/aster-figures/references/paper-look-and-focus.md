---
summary: 'The paper look (LaTeX face, thin lines, square corners) and the design pass: focus, each fact once, sizes, gaps.'
when: Making a figure look like a human-drawn paper figure, or acting on figures critique and generated-looking warnings.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:critique\b|kit\s+design\b)
  prompt:
    - paper look
    - paper style figure
    - academic look
    - figures critique
    - fig.focus
    - declare the focus
    - each fact once
    - figure looks childish
    - not academic
    - hand-drawn look
    - design pass
  ko:
    - 논문 스타일 그림
    - 학술적인 그림
    - 유치해 보여
    - 초등학생이 그린
    - 핵심 기여를 강조
    - 디자인 패스
    - 사람이 그린 것처럼
---

# The paper look and the design pass

Read this when a figure must read as drawn by a person for a paper, or when `figures critique` lists cuts.

## Why

People judge Aster's figures by whether they match top AI-venue figures drawn by hand. Earlier defaults drew two complaints: childish (clip art, flame badges, cards), then still "agentic" (colour by type, content placed twice, no clear hero). The paper look and the design pass answer both.

## Do

**The paper look.** The paper look is the default for method, architecture, pipeline and system
figures in every preset (`fig.style('illustrative')` or `look: 'preset'` only for a teaser drawn as
an illustration): words and math in the manuscript's LaTeX face (Computer Modern, or Times when its
preamble loads Times or a NeurIPS, ICLR, ICML or CVPR style), sub-figures titled above with "(a)"
centred below and whitespace between them, one 0.75 pt line with small heads, square corners, a
network as thin bars (`fig.nn`), frozen and trainable said in words (`fig.frozen`, `fig.trainable`),
and no icons unless the person asks; `figures check` (academic-look) counts cards, faces, clip-art,
colours, fill and corners. A gradient or feedback path stays short: it ends on the nearest part it
updates and runs in the clear band beside the row (`arrow({ route: 'under' | 'over' })`), never as a
loop round the figure (long-return); where the published figure has only a labelled arrow or a note,
draw that.

- **The design pass** (Aster's prompt says the same). Design pass: declare the focus (the
  contribution) with `fig.focus` before saving, so it alone takes the accent, a 1 pt outline and a
  label a step larger, and make it lead by size (1.6 to 6 times a typical part) or by place. Each
  fact appears once; refer, don't repeat: a second place points to it with an arrow, the same colour
  or a symbol, never the same words, value or picture again. Peers share one size, gaps come from
  one small scale (8, 16, 24), at most three box styles and three text sizes, no stacked token chips
  (one clean strip when the tokens are the point), pictures in a row the same size, no caption
  without its picture. After the first render run `figures critique`, make the cuts it lists before
  any polishing, then render and critique again.

- No prose in the figure: labels of a few words in the paper's notation, the caption explains. A
  legend only when three or four roles need a key or the person asks for one (`fig.legend`, small,
  beside or above the panels).

- Any `accent` (a swatch or #hex) is derived into tint, strong, ink and solid; in a world it
  becomes `a` and a near hue moves aside. Colour by role names, never library hex. Math is typeset by
  MathJax; `\text{}` comes out serif, so mix words and math with `text({ runs })`. `figures check`
  notes a monotone figure (one hue, or gray, on more than three module types) and warns when a
  figure looks generated: vivid outlines in the fill's own hue, one pastel step for every
  hue, library default colours, violet by default, red off a red loss, prose, legends,
  placeholders, faint gray words or content, hairline arrows, boxes over 60% empty, one tint
  behind everything, arrows over text, long detours, routes with many bends or along a shape's
  edge, a return path across more than half the page, a loss link across a data arrow or a loss
  name floating alone, uneven spacing, a lone flame badge, data glyphs under 24 px at print, empty regions, a page over a fifth blank, short dashed
  links, or a double-column figure taller than 2.8 in. Slanted arrows and boxes a few units off their row or column are ERRORs.

- `fig.design({ focus: [ids], colourBy: { dimension, value: [ids] }, data: [ids], brief })` declares the whole design in one call; `figures critique` reports against it.

## Don't

- Use clip art, flame or snowflake badges, icons, gradient cards, or a rounded font in the paper look; the illustrative look is opt-in.
- Repeat a fact: refer to it with an arrow, the same colour or a symbol.
- Polish before cutting: make `figures critique`'s cuts first (drop repeats, quiet what competes, merge styles).
- Add prose or legends the caption could carry.

## Checklist

- [ ] The focus leads by size (1.6 to 6 times a typical part) or place; it alone takes the accent, a 1 pt outline and a larger label.
- [ ] Peers share one size; gaps come from 8, 16, 24; at most three box styles and three text sizes.
- [ ] One 0.75 pt line with small heads; square corners; words and math in the manuscript's LaTeX face.
- [ ] `figures critique` run after the first render and again after each round.

## Recovery

- The focus does not lead: enlarge it or move it to the start of the reading path, and quiet everything else.
- `figures check` (academic-look) counts cards, faces, clip art, colours, fill and corners: remove what it counts.
- A deliberate departure (an illustrated teaser): say so in the brief and use `fig.style('illustrative')`.
