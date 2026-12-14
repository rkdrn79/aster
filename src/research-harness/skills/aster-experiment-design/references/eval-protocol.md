---
summary: Datasets, metrics, one protocol for every arm, planned leakage checks, sealed folders and cost measurements.
when: You choose datasets and metrics, fix the checkpoint or decoding rule, plan leakage checks or plan cost and speed measurements.
triggers:
  paths: ['**/sealed/**', '**/.sealed/**', '**/.aster/evaluator/**']
  prompt:
    [
      which datasets,
      standard benchmark,
      held-out set,
      ood setting,
      primary metric,
      leakage check,
      data split,
      checkpoint rule,
      speed claim,
      latency and memory,
      how to measure
    ]
  ko: [평가 데이터셋, 지표 선택, 데이터 누수, 홀드아웃, 속도 측정, 속도 향상, 지연시간, 측정할지]
---

<!-- Original Aster text. -->

# Evaluation protocol, leakage and cost measurement

Fix what is measured, on which data, under one rule for every arm, before any Run. `node H/cli.mjs` is the research harness; `H` is the parent folder of the path `aster research harness-path` prints.

## Why

Reviewers ask for more datasets or domains in 70% of papers, for the method's cost in 59% and for a different metric in 31%. Protocol slips hide behind good-looking tables: in one re-analysis, a max-over-checkpoints protocol explained most of two methods' reported gains. In the bench (Aster's blind test of plans for 16 accepted papers), recall of cost or runtime requests rose from 59% to 88% and of more-datasets requests from 0% to 44% once plans carried cost measurements, held-out roles and an out-of-scope list.

## Do

1. Datasets: each `datasets` row has a `role` (`main`, `heldout`, `ood`, `stress`, `sanity`), a `why` and `splits` (`select`, `report`). The field's standard benchmarks stay in the main table. A cheaper substitute goes in a pilot, or carries `"replaces"` (the standard set it stands in for) and needs the person's consent (`plan.benchmark-drift` warns).
2. Add at least one held-out, OOD or stress setting, or write `scope.heldoutReason` (`plan.heldout-missing`). A generality claim needs cells at two or more regimes: dataset family, backbone, scale or hardware (`plan.generality-single-regime`). Regimes you leave out go in `scope.outOfScope`.
3. Metrics: one primary metric per question, a reason for each (`plan.metric-unjustified`), a secondary where the primary is contested, and a direction and split.
4. Protocol: `protocol.checkpoint` (the last epoch or the last K, never best on test), `decoding` and post-processing are one rule shared by every arm, fixed before results. Best-of-k over variants or checkpoints is banned, or applied to every arm (`bestOfK` with `appliedToAllArms`). Report every setting, including losses. Score each system against the same reference.
5. Split hygiene: select on validation, report on test once, and no cell reads test metrics before the plan's report stage. Freeze and version the test set before scoring; use class-disjoint folds when classes must not overlap and causal time splits for time series. `plan.selection-on-test` fails.
6. Leakage checks are planned, not discovered. For every dataset with plausible overlap (pretraining corpora, time series, retrieval stores, reused benchmarks) write `leakageChecks` with `what` and `how`, or a `leakageReason` (`plan.leakage-unchecked` warns). Examples of `how`: near-duplicate search with more than one similarity measure plus a manual look at the hits, overlap between train and eval prompts, parity of inputs and targets across arms. Check that a planned filter leaves enough data (a date filter may leave few positives) and name a fallback.
7. Sealed folders (`sealed`, `.sealed`, `.aster/evaluator`) hold held-out data and frozen scorers. Read them and score through them; never write or edit a scorer to move a number.
8. Cost measurements (`costMeasurements`: `id`, `what`, `methods`, `protocol`, `cell`) compare the method with its main baseline at three levels: a micro-benchmark of the cause (for example memory traffic), an op-level sweep over input size with every baseline run to its out-of-memory limit, and end-to-end time to the same quality with at least 10 repeats. State hardware, precision, warm-up and repetitions, and run both on the same stack. Without one, `plan.cost-unmeasured` warns.
9. A speed claim compares at equal quality (or equal runtime) and, where it applies, gives the break-even number of uses. FLOPs alone are not a speed measurement; reviewers asking about cost mostly ask what the method costs, not for a bigger model.

## Don't

- Do not swap a cheaper dataset or model into the main table without `replaces` and consent.
- Do not choose a checkpoint, temperature or threshold on the report split.
- Do not take the best of several variants for the method and one run for the baseline.
- Do not claim efficiency in the paper without a measurement cell in the plan.
- Do not discover leakage from a surprising number; plan the overlap check first.

- **"The benchmark is standard, so no leakage check"**: Pretraining corpora and benchmark reuse are the usual routes; write the check or the reason.
- **"FLOPs show the speedup"**: Wall-clock on one stack at equal quality is what reviewers ask for.

## Checklist

- [ ] Standard benchmarks are in the main table; substitutes carry `replaces` or sit in a pilot.
- [ ] A held-out, OOD or stress setting exists, or `heldoutReason` is written.
- [ ] One protocol field is shared by every arm; `leakageChecks` or `leakageReason` is present.
- [ ] A `costMeasurements` entry compares the method with its main baseline.

## Recovery

- A check flags selection on test: move selection to validation, rerun the affected cells, say so in the plan.
- A planned leakage check finds overlap: remove it from the evaluation set, record the count, rerun the affected cells.
- The standard benchmark is too costly: keep it in the main table, run the cheap one as a pilot, and show the cost with `ask`.
- Stop and ask the person when the only held-out data is itself exposed, when no scorer is frozen, or when a metric the venue requires is not available.
