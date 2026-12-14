---
summary: Plan-time seeds, repeat unit, variance, one win rule and judge validation; later statistics belong to `aster-analysis`.
when: You set statistics, seeds, selection splits or a judged metric in a plan, or a gain sits near the seed spread.
triggers:
  prompt:
    [
      how many seeds,
      repeat unit,
      variance,
      confidence interval,
      paired bootstrap,
      minimum effect,
      multiple comparisons,
      judge validation,
      significance test,
      statistical test should,
      what statistical test,
      before we run anything
    ]
  ko: [시드 몇 개, 유의성 검정, 최소 효과, 분산, 신뢰구간, 본 실험 전에, 심판 점수, 계획에 넣어]
---

<!-- Original Aster text. -->

# Seeds and statistics: the plan-time rules

Decide before any Run what will be repeated, how spread is reported and how a win is called. Tests, intervals and tables after the Runs finish belong to `aster-analysis`.

## Why

Models already put seeds and variance in a plan; reviewers rarely ask for seeds (14% of papers), tests (6%) or leakage checks, so the slips survive review. The slips that recur: a gain below one seed std called an improvement, the better of two variants chosen per task for the method only, selection and reporting on the same seeds, and no correction over hundreds of tests. Each is cheap to prevent in the plan and `plan check` finds it mechanically.

## Do

1. Seeds: `statistics.seedsMain` of at least 3 on main cells, 5 when the `minEffect` is near one seed std. Measure the baseline's spread first (an S0 cell with 3 seeds) and compare. `plan.seeds-too-few` fails otherwise. The seed lives in the config and the Run name; a metric's `split` names data, never a seed.
2. Repeat unit: `statistics.repeatUnit` is `seed`, `seed+split` or `whole-sweep`. When arms are tuned, repeat the whole sweep (tuning, initialisation, split), not only the final run. Success rates on few items carry binomial intervals.
3. Variance: `statistics.variance` is one of `std`, `se`, `ci95`, `bootstrap-ci`, the same in every table. Missing `variance` or `repeatUnit` fails (`plan.variance-unspecified`).
4. One rule for calling a win: `statistics.test`, a paired test or a CI of the difference such as `paired-bootstrap`, applied with the question's `minEffect`. If you use none, write `testReason`. `plan.difference-rule-missing` warns.
5. One statistical procedure per question. Only above ten comparisons add `statistics.multipleComparisons`; `plan.multiplicity` informs, and extra procedures on a small plan raise `plan.over-engineered`.
6. Selection on validation only: `hyperparameters.selectionSplit` is a validation split, the report split is touched once, and seeds used for selection are not the seeds used for reporting. `plan.selection-on-test` fails.
7. One checkpoint and decoding rule for every arm (`protocol.checkpoint` such as the last epoch, `decoding`). Best-of-k over variants or checkpoints is banned, or applied to every arm; `plan.protocol-per-arm` fails.
8. A judged metric (an LLM judge or human ratings) needs a cell with purpose `judge-validation` before the main results: a human-rated subset, agreement with humans next to human-human agreement and chance, and randomised answer order. `plan.judge-unvalidated` fails; `humanEval` states `needed` and `reason`.
9. An aggregate improvement ("12% average") is written with its formula and inputs next to the claim so the number can be recomputed.

## Don't

- Do not report the better of two variants per task for the method only.
- Do not write "matches" or "no difference" without a spread or interval.
- Do not stack procedures (Holm families, equivalence tests, cross-fitting) on a plan with a few comparisons: judges called such plans hard to execute.
- Do not run significance tests in the plan; name the rule and leave the arithmetic to `aster-analysis`.

- **"3 seeds is the norm"**: With a `minEffect` near the spread, 3 seeds cannot separate a win from noise; use 5.
- **"We report the best checkpoint"**: It is a different protocol per arm unless every arm gets the same rule.

## Checklist

- [ ] `seedsMain` is at least 3, and the baseline's spread was compared with `minEffect`.
- [ ] `repeatUnit`, `variance` and the win rule (`test` or `testReason`) are written.
- [ ] Selection and reporting use different splits and different seeds.
- [ ] A judged metric has a `judge-validation` cell ahead of the main stage.

## Recovery

- The seed spread is larger than the `minEffect`: raise seeds to 5 or more, or ask the person whether a larger effect is the real bar.
- Judge and human agreement is low: fix the rubric or the judge prompt in the validation cell before any main result uses it.
- `plan.selection-on-test` fires: move selection to a validation split and say what changed.
- Stop and ask the person when the only available split is the test set, when seeds the budget affords are fewer than 3, or when the person wants a win called on a gap inside the spread.
