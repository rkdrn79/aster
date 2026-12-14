---
summary: Record compute without inventing it, build costs from a basis, tier and cut cells, set stopping rules.
when: You record compute, estimate cell costs, tier or cut cells, or a plan does not fit the budget.
triggers:
  commands: ['(cli\.mjs|aster research)\s+plan\s+(costs|estimate|overview)\b']
  prompt:
    [
      gpu hours,
      compute budget,
      cost estimate,
      plan estimate,
      plan costs,
      what to cut,
      must should could,
      budget cuts,
      stopping rules,
      over budget
    ]
  ko:
    [
      GPU 시간,
      연산 예산,
      비용 추정,
      무엇을 자를지,
      중단 조건,
      안 들어가,
      무엇부터 잘라,
      잘라야,
      예산 안에
    ]
---

<!-- Original Aster text. -->

# Compute budget, cost basis, tiers and cuts

`node H/cli.mjs` is the research harness; `H` is the parent folder of the path `aster research harness-path` prints. This topic covers what a plan may say about compute, how each cell cost is built, and how cells are ranked and cut.

## Why

Plain plans were over-scoped without exception and none was judged feasible: costs were guesses, tuning was left uncounted, and when a plan had no budget it invented one (600 GPU-hours, a 21-day window). Once costs came from a cost basis and `plan overview` listed cuts (Aster's blind test of plans for 16 accepted papers), plans that fit the recorded compute rose from 6 of 12 to 16 of 16 (71% of the budget used), cells fell from 51 to 33 and padding fell with tiers. In an earlier trial, cuts made for cost removed exactly what reviewers ask for: training-speed evidence, extended-training baselines, extra datasets, reviewer-named baselines.

## Do

1. Never invent a budget. Ask, and record the person's own numbers in `scope.compute` with `"source": "user"` (or `"compute-policy"` from `aster gpu`). GPUs and days they named are their budget: `"gpus": 4, "days": 10` counts 4 x 10 x 24 = 960 GPU-hours, and `reserve` (20% unless they say otherwise) stays spare for reruns and debugging. People and weeks go in `scope.team`. With no compute given, leave `gpuHours` out, set `"source": "unknown"` and let the tiers carry the cost. A number without that source fails `plan.budget-assumed`; none at all warns `plan.budget-unknown`.
2. Build costs from a few unit costs in `costBasis` (`what`, `gpuHours`, `basis`). Sources: a prior Run (`plan costs` lists this project's timed Runs as GPU-hours), a number the paper reports, a measurement, then `plan estimate --params N --tokens N --gpu a100` (6 x N x D to train, 2 x N x D to infer, at an MFU, `--mfu`, default 0.35; `--kind train|infer`) or `plan estimate --step-seconds S --steps N` from a measured step time. It prints the basis to quote. Each cell's `cost.source` is `prior-run`, `paper`, `measured`, `timing-cell` or `estimate`.
3. A weak basis gets an S0 timing cell, and the estimate stays provisional until it runs. Count tuning trials in the cost (a cell with purpose `tuning`, or `tuningCostIncluded`). Findings: `plan.cost-missing` fails; `plan.cost-unsourced`, `plan.cost-basis-missing`, `plan.tuning-uncosted` warn.
4. Tiers: `plan overview` ranks every cell by what it decides: the claims it supports (main counts most), the reviewer requests it answers (likely demands most), the comparisons it anchors and the closest prior methods it runs. Mark each cell `must` (claim-critical), `should` or `could`. Keep about 30 cells and at most 3 `could` cells, those answering a likely request, and no cell that decides nothing (`plan.no-decision`; also `plan.optional-padding`, `plan.untiered`).
5. Fit it yourself: kept cells stay within the budget less the reserve; shrink or drop the lowest priority first and leave the person only real trade-offs. `plan overview` lists the cuts that would fit, lowest priority first, with what each loses: claims, reviewer requests, baselines, comparisons. `plan.over-budget` fails when the must tier alone exceeds the budget (say so plainly and ask for compute or the person's cuts); `plan.cuts-needed` and `plan.no-reserve` warn.
6. Know what a cut loses: a `could` cell, usually nothing a claim needs; a second dataset, the held-out or generality evidence asked in 70% of papers; a second-tier baseline, the missing-baseline request (74%); a sensitivity sweep, 47%; the cost cell, 59%; seeds below 3, the variance. A cheaper dataset in the main table is not a cut: it needs `replaces` and the person's consent.
7. Stopping rules: a stage's budget spent means stop and ask; three failed Runs of one cell means checkpoint; a gate failing twice means back to draft. `plan.no-stopping-rule` and `plan.stage-over-budget` warn.
8. The person decides in Aster's Plan view: the budget (`plan budget`), which cells to uncheck or which suggested cuts to take (each needs an out-of-scope reason), the `ask` items, and approval (`plan approve` pins the revision and proposes the first stage; later stages follow with `plan propose-stage` after their gates). These three commands are refused in agent sessions.

## Don't

- Do not count only final Runs: promised tuning, reruns and the contingent analysis need hours too.
- Do not cut evenly across all cells; cut from the bottom of the priority order.
- Do not cut a cell answering a likely baseline, dataset, ablation or cost request for cost: resolve it as `ask` with its GPU-hours.
- Do not state a dataset size, seed spread or run time as fact without a source; write "provisional until S0 timing".

## Checklist

- [ ] `scope.compute` has the person's source, or `unknown` with tiers shown.
- [ ] Every cell cost has a `source`, and `costBasis` holds the unit costs.
- [ ] Tuning is counted; `plan overview` shows the fit line; at most 3 `could` cells.
- [ ] Stopping rules exist and the cut list names what each cut loses.

## Recovery

- No timed Runs exist: add an S0 timing cell, mark estimates provisional, rerun `plan check` once it has run.
- `plan estimate` and a timed Run disagree: use the Run and note the difference.
- The must tier does not fit: report the must total against the budget, show the first cuts with their losses, stop.
- Stop and ask the person when no compute figure exists, when must cells alone exceed it, or when a cut would leave a main claim without evidence.
