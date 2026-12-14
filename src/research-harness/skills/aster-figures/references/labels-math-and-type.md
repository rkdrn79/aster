---
summary: Labels, TeX math, fonts, text sizes, operators and code cards; measuring a label before placing it.
when: Writing a label, a formula, an operator node, a legend or a code card, or when a lint finding mentions text size or overlap.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:measure|kit\s+(?:math|text|node|code|legend|switch))\b
  prompt:
    - figure label
    - label math
    - math in the figure
    - tex in a label
    - latex in the figure
    - font in the figure
    - text size in the figure
    - operator node
    - concat node
    - code card
    - legend for the figure
    - small text in the figure
  ko:
    - 그림 라벨
    - 라벨 수식
    - 그림 안의 수식
    - 그림 글자 크기
    - 그림 폰트
    - 연산자 노드
    - 그림 범례
---

# Labels, math and type

Read this when you write a label or formula, place an operator or a code card, or fix small or overlapping text.

## Why

Reviewers read figures at print size, and generated figures give themselves away by prose, fonts that differ from the paper, and formulas set in the wrong face. The kit typesets math with MathJax and prints plain words in the figure's font.

## Do

- MathJax sets `\text{}` in serif, so mix words and math with `text({ runs })`; in an arrow label the runs are `['score ', { tex: 'r_t' }]`.
- **Math** is TeX (double the backslashes in a JS string): `x_t`, `s^{(i)}` (brace scripts),
  Greek and symbol macros, `\mathcal{L}` (printed L), accents in scripts (`E_{\bar\theta}`); arrow
  `label` prints words as words and math as TeX, `labelText` exactly as written.
- Mix words and math in any label: `'score $r_t$'` (plain words print in the figure font).
- Size a label before placing it: `figures measure "TEXT" [--size N] [--box]` or `fig.measure` returns its width (`--box`: the box a kit box needs).
- Size cards, bubbles and networks with `fig.measure` first, and fix any kit warning `figures run` prints.
- Two text sizes per page: 8 pt (16 units) for labels and 7 pt (14) for notes, nothing smaller; math with scripts at label size so scripts stay at 5.5 pt or more.
- Fonts follow the look: Latin Modern Roman (`fontFamily` 20) in the paper look, TeX Gyre Termes (21) when the preamble loads Times or a NeurIPS, ICLR, ICML or CVPR style, Liberation Sans (9) in a preset's own look, Nunito only in the illustrative look. No bold or italic.

**Operators, switches and code.** `node({ symbol: 'minus' })` for ε̂ − ε, `'concat'` for a
concatenation (never a plus), `'plus'` for a sum; a routing choice (a conditioning switch) is
`fig.switch` (ports `<id>-in`, `-out0`, `-out1`). An agent's program goes in `fig.code({ code,
highlight: [{ line, text }] })`, which keeps indentation in a monospace font; `card` is for prose.
A legend keys arrows and operators too: `legend({ items: [{ label, role: 'cond' }, { label,
swatch: 'switch' }, { label, symbol: 'concat' }] })`.

## Don't

- Write prose in a figure: labels are a few words in the paper's notation; the caption explains.
- Guess how a label prints: a plain word prints as text, a macro, `_`, `^` or `$…$` as TeX, and `labelText` prints exactly as written.
- Use emoji, anywhere.
- Let a label touch an arrow, a head or another label: `figures check` reports `text-overlap`, `arrow-over-text` and `paper-overlap`.

## Checklist

- [ ] Every label is a few words or a symbol; no sentence.
- [ ] Math uses the notation of the manuscript's method section.
- [ ] Nothing is under 7 pt at the final width (open the print-size PNG).
- [ ] Operators use `node({ symbol })`; a concat is never a plus; a program is `fig.code`, not a card.
- [ ] A legend exists only for three or four roles that need a key, or when the person asked for one.

## Recovery

- A label is wider than its short arrow: make it its own text beside the arrow and join them with a short arrow (`to: { on: '<arrow>', at: 'auto' }`).
- A label wraps badly: `\n` breaks a line; `labelText` prints it exactly as written.
- The font looks wrong: the page's style or `look` was changed; `figures show` prints the style.
