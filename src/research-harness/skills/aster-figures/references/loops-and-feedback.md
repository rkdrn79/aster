---
summary: 'Figures whose method is a loop: agent loops, RLHF, data engines, feedback and gradient paths that stay short.'
when: The method acts, is evaluated and updates itself, or the figure needs a return path, a feedback arrow or a gradient arrow.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+kit\s+(?:examples\s+)?(?:agent-loop|reflexion|rl|agent|ring|cycle)\b
  prompt:
    - agent loop figure
    - feedback loop figure
    - loop figure
    - rlhf figure
    - rl loop figure
    - data engine loop
    - reflexion figure
    - gradient path in the figure
    - return path in the figure
    - feedback arrow
    - closed loop figure
  ko:
    - 에이전트 루프 그림
    - 피드백 루프 그림
    - 루프 그림
    - 되돌아가는 화살표
    - 그래디언트 경로
    - 강화학습 루프 그림
---

# Loops and feedback

Read this when the method is a loop or the figure needs a return, feedback or gradient path.

## Why

When the method is a loop, the loop is the hero. A row of steps with no way back hides it, and a long arrow round the figure buries it. Keeping return paths short and local is what makes the loop readable.

## Do

**Loops and feedback.** When the method is a loop (an agent that acts, is evaluated and
reflects; a data engine; RLHF's sample, score, update), the loop is the hero: put its stages on
one ring or one row with a single return path, draw that path in `role: 'main'` (`cycle` or a
`curve` in an illustration) and name what flows back on it ("reflection", "reward"). What sits
outside the loop (the environment, a memory) stays beside it and joins with ordinary arrows.
Feedback inside a block (a recurrent state, a memory written and read back, a residual) stays
inside that block's panel: a short `skip` or a return elbow beside the forward path in the `side`
weight, never a long arrow around the figure. Keep back arrows few, each labelled. A gradient or
feedback path ends on the module whose parameters it updates (the MLP θ inside the NeRF panel,
the policy), never on the region around it or a picture it passes on the way; `figures check`
(grad-target) says where to carry it. Run it in the clear band right under (or over) the parts it
passes, `arrow({ id, from, to, role: 'grad', route: 'under' })`, not round the whole figure:
`figures check` (long-return) warns when a return path reaches across more than half the page;
then end it on the nearest part it updates (DreamFusion's arrow ends at the NeRF block), or, as
NeRF's own figure does, leave the arrow out and say it in a short note. Parallel parts stay parallel: when the request says every
answer is a token sequence or every stage has a count, draw it on every one, not only on the one
you highlight.

- a loop (Voyager's curriculum proposing tasks, an agent's act–check–refine cycle, a data
  engine): the items on a ring joined by arcs (`fig.ring`), or one row with its return path
  drawn, never a row of steps with no way back;
- what feeds back where (a passed check adds a skill, a failed one refines the program, progress
  updates the curriculum), and the indices that tie parts together (vertex numbers to table rows).

For agent and reasoning figures, start from the `reflexion`, `prompting` or `trajectory` template.

- Items on a ring: `fig.ring`; a loop in an illustration: `cycle` or a `curve` in `role: 'main'`. A feedback arrow takes `role: 'feedback'`, a gradient `role: 'grad'`, both with `route: 'under'` or `'over'`.
- Start from `figures kit examples agent-loop` (four boxes on an ellipse, an "errors" note with feedback arrows, a skill-library cylinder beside it), or from the `reflexion`, `rl`, `agent` templates.

## Don't

- Draw a return arrow round the whole figure; `figures check` warns `long-return` past half the page.
- Colour every back arrow; keep few and label each.
- End a gradient arrow on a region, a picture it passes or an unrelated block: it ends on the module whose parameters it updates (`grad-target`).
- Put the environment or a memory inside the loop: it stays beside it and joins with ordinary arrows.

## Checklist

- [ ] The loop's stages sit on one ring or one row with a single return path in `role: 'main'`.
- [ ] What flows back is named on the path ("reflection", "reward").
- [ ] A cycle runs clockwise with the environment at the bottom.
- [ ] Feedback inside a block stays inside that block's panel.

## Recovery

- `long-return`: run the path in the clear band under or over the parts it passes and end it on the nearest part it updates, or leave the arrow out and say it in a short note, as NeRF's own figure does.
- A deliberate long return: `fig.allow('many-bends', [id])` and say why.
