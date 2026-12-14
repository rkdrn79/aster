---
summary: 'Page and panel layout: column sizes, titled panels, (a)(b)(c) sub-figures, small pages, shared legends, fit.'
when: Laying out a figure with several panels, setting or respecting a page size, compacting for a small page, or fixing an overfull or sparse page.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:new\b[^\n]*--size|kit\s+(?:panel|teaserGrid|group|layout)\b|plot\s+new\b[^\n]*--kind\s+results)
  kinds:
    - multi-panel-claim
    - results
  prompt:
    - multi-panel figure
    - subfigure
    - sub-figure
    - sub-caption
    - subcaption
    - single column figure
    - double column figure
    - figure is too tall
    - page is sparse
    - figure too crowded
    - panels in the figure
  ko:
    - 멀티 패널
    - 패널 배치
    - 서브 피규어
    - 서브캡션
    - 단일 컬럼 그림
    - 더블 컬럼 그림
    - 그림이 너무 커
    - 그림이 빽빽
    - 페이지 크기
---

# Pages, panels and small pages

Read this when a figure has several panels, when the page size is set or sparse, or when a page is crowded.

## Why

A figure is read at its column width: 3.25 in (468 units) single, 6.75 in (972) double, 144 units per inch. Crowding, empty regions and text under 7 pt are what reviewers see first. A page the person or Aster set is kept and filled; resize only a page you sized yourself.

## Do

- `figures new --name "<name>" --size single|double|WxH` makes the page frame; keep 12 units of margin and fill the rest (about 2:1 to 3:1, under a fifth blank, short connectors).
- Several data panels are one `ap.panels` layout in a plot (`"abc"`, `"ab;cc"`), placed with `fig.plot`; several diagram panels are `panel({ around, title })` or `fig.teaserGrid`, equal in size on one baseline, with `subcaption` under each.
- Sub-figures sit apart in whitespace with the title above and "(a)" centred below; compare methods in side-by-side panels with the same data on both sides (`panel({ same })`).
- `fig.legend` once, shared, only for three or four roles or when asked.

- **Page.** Scene units, x right, y down; 144 per inch, so 1 pt is 2 units. The page is the locked
  frame `figure-page` at (0, 0): single column 3.25 in (468) wide, double column 6.75 in (972);
  the height follows the content: `fig.setPage({ heightIn })`. Keep 12 units of margin and fill
  the rest; arrows straight or one elbow, never through a box, short and local. Elements on the
  page carry `"frameId": null`; never move the page.

- **Many plots in one figure** are one `ap.panels` layout, never separate images side by side:
  `"abc"`, `"ab;cc"` (c spans), `(rows, cols)`; `width_ratios`, `kinds` (`3d`, `polar`, `joint`,
  `legend`, `off`), `sharex` / `sharey` (`True`, `"row"`, `"col"`, `["ab"]`; inner tick labels
  hide), `labels="(a)"` with `titles`, `label_loc="bottom"` for subcaptions, `legend="bottom"`,
  `"top"` or `"right"` then `p.legend()` (the cell fits the legend, columns fit the width;
  without a cell it goes above the panels), `p.xlabel` / `p.ylabel` for one label under several
  panels, and `p.inset(key, xlim=…, ylim=…)` for a zoom. `ap.legend(ax)` takes a corner clear of
  the data; a line over a band gets a line-over-fill entry (`ap.handle(kind="band")` by hand).

- Groups as titled panels (`panel({ around, title: 'DiT block ×N' })`; `outline: true` is a
  thin square line, `'dashed'` only for an optional or repeated group; a title starting "(a)"
  makes a sub-figure in whitespace, its title above and "(a)" below); boxes sized to their
  label with 6–8 pt of padding (a shared bar spanning its inputs takes `bar: true`); notes and
  masks beside what they explain; two text sizes on every page, 8 pt (16) and 7 pt (14), nothing
  smaller, and no gray words fainter than the preset's `muted` (its quiet gray, #666 in graphite);
  math with scripts
  at label size (16), so its scripts stay 5.5 pt or more; labels a few words in the paper's
  notation; no prose, the caption explains. A double-column page you size yourself
  stays 2.8 in tall or less.

**A page set for you.** When the person or Aster set the page, keep it. If the content does not
fit (`page-overfull`: stub arrows, labels on heads and text over shapes at once), compact it and
keep everything the request names; merge only what you added, turn routine steps into arrow
labels, and say in the reply anything you left out; `fig.setPage` on their page prints a kit
warning.

**Small pages:** when the person or the task sets a page 1.1–1.9 in tall, or a single column with
many parts, keep text at 7 pt (14 units) or more and pictures at 0.5 in (72 units) or more, and keep
everything the request names: every module, label, formula, listed item and the legend it asks for
(`fig.legend({ asked: true })`). Compact first: shorter words for what you added, labels stacked on
two lines, gaps of 8 instead of 16, one shared legend row, a formula inline beside its symbol (`z
\in \mathbb{R}^{h \times w \times c}` next to z) or on a short second line; only then merge or drop
what you added yourself (a routine step becomes an arrow label). Nothing may overlap: when a formula
has no room, move it under its panel, shorten it (`\mathrm{softmax}(QK^T/\sqrt{d})V`) or stack it on
two lines a full line apart, and keep 4 units between it and any box, line or word (`figures check`:
text-overlap, paper-overlap, arrow-over-text). `figures check` (small-page) lists what to compact,
and your reply says anything you left out.

## Don't

- Ask the person about the page size or offer another one; only when `figures check` notes a sparse page, suggest a size once in the reply.
- Shrink text below 7 pt or pictures below 0.5 in to make things fit; merge only what you added.
- Draw panels as cards, or one shared tint behind everything.
- Let a double-column page you size yourself exceed 2.8 in tall.

## Checklist

- [ ] Page size kept or deliberately chosen; content fills it.
- [ ] Panels are equal, aligned, evenly spaced; captions on one baseline.
- [ ] Everything the request names is there (modules, labels, formulas, listed items, the legend it asks for).
- [ ] The print-size PNG was opened and every label reads.

## Recovery

- `page-overfull` (stub arrows, labels on heads, text over shapes at once): compact first, then merge what you added; say what you left out.
- `small-page` lists what to compact; `fig.setPage` on a page the person set prints a kit warning.
- Panels too narrow for their glyphs: `rows: 2` or fewer panels (teaserGrid warns).
