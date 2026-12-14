---
summary: One ablation per component with a fixed default and budget, factorials for interactions, probes and sensitivity.
when: You plan ablations, mechanism probes or hyperparameter sensitivity, or a reviewer asks which component matters.
triggers:
  prompt:
    [
      ablation study,
      remove a component,
      mechanism probe,
      hyperparameter sensitivity,
      factorial,
      one factor at a time,
      because of,
      ablation plan,
      which ablations,
      ablation structure,
      component ablation,
      plan the ablations,
      need an ablation,
      components of my method
    ]
  ko:
    [
      어블레이션,
      구성요소 제거,
      하이퍼파라미터 민감도,
      메커니즘 분석,
      어블레이션 계획,
      를 뺀 실험,
      뺀 실험,
      때문에 좋아졌
    ]
---

<!-- Adapted for Aster from wanshuiyin/Auto-claude-code-research-in-sleep ablation-planner @676f77f0 (MIT, (c) 2026 wanshuiyin). Rewritten for Aster; ML sections are Aster's own. -->

# Ablations, probes and sensitivity

Plan which component each ablation isolates, what it should show, and in what order to run them.

## Why

Reviewers ask for a missing ablation in 48% of papers, usually naming the component, and for hyperparameter sensitivity in 47%. In the bench (Aster's blind test of plans for 16 accepted papers), ablation recall rose from 66% to 80% under the harness, but sensitivity recall fell from 67% to 62%, the only item type that fell: plan sensitivity explicitly instead of hoping it appears.

## Do

1. List every component in `methodComponents`. Each points at an `ablation` id, or has `"ablation": "none"` with a `reason` (`plan.component-unablated` fails otherwise).
2. Each entry in `ablations` states the contract: `component`, a fixed `default` (the full configuration everything varies from), a declared `budget` (for example 100 epochs against 1000 for the headline, the same for every row of one table), `cells`, and a `structure`. A missing part raises `plan.ablation-no-default`. Change one factor at a time.
3. Pick the `structure`: `remove` drops the component; `swap` replaces it with a simpler or fixed alternative; `sweep` varies one knob over levels; `stepwise` walks from the baseline to the full method one change per step, with seed spread at each step; `factorial` crosses factors; `add-on-top` adds the component to a baseline.
4. Interactions get factorials. Where two choices may interact (a core step and a code trick, weight decay and a regulariser), run the 2 x 2 with at least 3 seeds. With more than about 5 interacting choices, use grouped random search around a base configuration, not one at a time.
5. "Because of X" needs a run without X. Every cause named in a cell's `expect` links to a cell that removes or varies only X.
6. Every `mechanism` claim gets an `analysis` entry of kind `mechanism-probe` that measures something other than the task metric: what the representation can predict, a train and held-out divergence, memory traffic against runtime (`plan.mechanism-unprobed` warns).
7. Sensitivity: list each of the method's own knobs in `hyperparameters.sensitivity` (`knob`, `levels`, at least 3 around the default) or give `sensitivityReason` (`plan.hparam-sensitivity` warns). Plan the sweep as cells with purpose `sensitivity` in S3 at the ablation budget, at least for the most doubted knob.
8. Give every ablation cell: the question it answers (its purpose), the result expected if the component matters (`expect`, for example "val MSE rises by more than 0.5 seed std on D1"), and a priority as `tier` (`must` for a core component, `could` for a nice-to-have).
9. Prune and order: list the ablations you skip as unnecessary (a component identical to the baseline's, a duplicate of another cell) with the reason. Order cells for the most early information: component ablations before hyperparameter sweeps, config-only changes before code changes, the cheapest decisive cell first.
10. Show the pre-mortem's R3 reviewer the unpruned list before you cut it; reviewers name the component, so cut after they have.
11. A delta below the recorded seed spread is labelled "within noise", never an effect. A negative result stays in the plan's analysis.

## Don't

- Do not run "just try it" ablations with no stated expectation.
- Do not mix budgets between rows of one table, or run ablations at the headline budget when the plan declared a reduced one.
- Do not credit a gain to a component you never removed or varied alone.
- Do not drop ablations silently when compute is short: propose the cut, say what it loses, and ask.

## Checklist

- [ ] Every component has an ablation or a written reason.
- [ ] Each ablation names `default`, `structure` and `budget`.
- [ ] Interacting factors have a factorial cell; each `mechanism` claim has a probe.
- [ ] Sensitivity is planned or excused, and ablation cells carry `expect` and `tier`.

## Recovery

- The ablation shows no effect: record it; the component needs a reason to stay in the method, which is the person's call.
- A delta sits inside seed spread: add seeds (5 when the effect is near the spread) before you label it.
- The ablations do not fit the budget: keep one per core component, move sweeps to `could`, and show the cut list.
- Stop and ask the person when two components cannot be separated without code the method does not have, or when the budget forces removing the ablation of a component the paper's main claim rests on.
