---
summary: "Showing the training objective in a figure: name, symbol, compare link, formula or none, each term's scope."
when: The method has a loss or objective that the figure must show, or a loss link is flagged by figures check.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:critique\b|kit\s+(?:loss|compared|highlight)\b)
  kinds:
    - loss
  prompt:
    - loss term in the figure
    - objective in the figure
    - draw the loss
    - show the loss in the figure
    - loss link
    - draw the objective
    - training objective figure
    - stop-gradient arrow
    - teacher forcing figure
    - contrastive loss figure
  ko:
    - 목적 함수 도식
    - 손실 함수 그림
    - 로스를 그려
    - 손실 항 그림
    - 스톱 그래디언트
---

# The objective in a figure

Read this when the figure must show a loss or training objective.

## Why

Papers vary the objective, and the full formula usually lives in the text. A figure that always draws "formula in a red box" reads as templated; the form should fit this figure, in ink, with the whole objective in the caption you propose.

## Do

**How to show the objective.** Papers vary it, and the full formula usually lives in the text, so
draw the loss the way this figure needs it, in ink, and put the whole objective in the caption
you propose. `loss({ form })`:

- `name` ("L1 loss", "cross-entropy", "contrastive loss"; runs mix words and math) or `symbol`
  (`\mathcal{L}_{DPO}`, `H(P_t, P_s)`): a method block diagram. MAE and DINO print a short label
  or symbol beside the two outputs.
- `compare`: no node, a two-headed link (or `link: 'bracket'`) between prediction and target with
  a small label ("ℒ₁", "match"); V-JEPA writes "L1" on the link.
- `formula`: only when the equation itself is the point of the figure.
- `none`: a teaser or an illustration leaves it to the caption; predictions and targets stay
  marked. The DPO teaser has no formula: its arrows say "maximum likelihood".
- Several losses: names or symbols, each beside what it compares, the formulas in the caption.

No frame by default (`boxed: true` gives a thin gray one), ordinary links (`links: 'dashed'` for
dashed ones), at least the size of a component label. Let the kit place it: it lands between
prediction and target, clear of other items, and two losses each sit beside what they compare
(`side` only to override). A note about it goes in `loss({ note })`, never loose text under it;
teacher-forcing rings join on the side away from the input arrows (`join` chooses). Keep its links short and out of the
arrow field: a dashed link never crosses a solid arrow and runs under a quarter of the page
width. Colour only when the person asks (`tone: 'accent' | 'red'`), or when two losses must be
told apart, then in the figure's own hues.

- Every term of the training objective, each loss over everything it covers: predictions and
  targets stay separate tensors, each framed on its own, that meet only at the loss
  (`loss({ predictions: [...], targets: [...] })`, `compared`, `highlight` for patch-wise
  alignment); the kit places it a short stub from the sets, between them when they are
  stacked. Teacher forcing: the targets are the inputs shifted by one, interleaved with other
  tokens, so ring each (`group: 'rings'`) under one link. A preference loss (DPO, Bradley–Terry)
  links the two models' outputs (`inputs`); an RL objective links the reward and the policy's
  samples.

- Let `loss()` place itself; if it throws, use the `cx, cy` it suggests.

## Don't

- Fix the loss as a formula in a red box every time, or colour it unless the person asks or two losses must be told apart.
- Draw a loss as a name floating alone, or a link that crosses a data arrow or runs longer than a quarter of the page width.
- Merge predictions and targets into one tensor: each is framed on its own and they meet only at the loss.

## Checklist

- [ ] Every term of the objective is shown, each over everything it covers.
- [ ] The form (`name`, `symbol`, `compare`, `formula`, `none`) fits this figure.
- [ ] The loss sits beside the two things it compares, one short link each.
- [ ] The caption proposal holds the full objective when the figure does not.

## Recovery

- `loss()` throws for lack of room: use the `cx, cy` it suggests.
- The loss link crosses a data arrow: move the loss to the free side (`side`) or shorten the link.
- Two losses look alike: name or symbol each, beside what it compares, formulas in the caption.
