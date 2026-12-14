---
name: aster-analysis
description: 'Turns finished Runs into numbers: first look at the data, seed variance, significance, results tables, human evaluation. Use when comparing Runs or asking whether a gain is real (유의성, 시드, 결과 표). Not for plots (aster-figures), paper text (aster-writing) or launching Runs (aster-runs).'
metadata:
  display-name: Aster analysis
  short-description: Statistics, seeds and results tables
---

# Analysis

Follow `aster-core` too: `H` below is the harness folder it explains.

Turn finished Runs into numbers a reviewer can trust: look at the data, size the spread, compare with an interval, tabulate, and trace every printed number to a claim. This skill reads records; launching Runs belongs to `aster-runs`.

## Rules

1. Load and print the data's shape (rows, columns, dtypes, nulls, duplicates, min and max, Run states) before any claim. Every number comes from a command output you can name, not from reading a table by eye or from an earlier summary.
2. Seeds (or splits, or whole sweeps) are the units, not examples. State n, the effect size and an interval for every comparison; a difference with no n and no interval is not reported.
3. A delta below the seed spread is no result: write "not distinguishable from noise" and do not rank.
4. Compare at the same step, under the same conditions, with one stated selection rule (`last`, `best` or `step N`). Label single-seed Runs.
5. Choose the statistic before you look. If you chose the test, metric or slice after seeing the data, say so, and say how many slices, metrics or comparisons you tried.
6. Association is not cause: write "caused" only for a one-factor change or a randomised design.
7. Never report observed power; give the minimum detectable effect at the achieved n.
8. Numbers reach the paper only through `claim add`. Tables, figures and notes are recorded with `analysis add`.
9. Judged metrics: people's ratings decide. An agent judge is recorded with `--judge-model`, validated on person-rated samples before its results count, and never recorded as `--by user`.
10. Conclusions and the acceptance of findings are the person's.

## Route

Open a reference as `references/<topic>.md` beside this file, or run `aster skills get aster-analysis --reference <topic>`.

| Situation                                                                         | Reference                                   | When                                                      |
| --------------------------------------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------- |
| Numbers from Runs are about to be described, compared or tabulated                | `references/data-first-look.md`             | First, before any claim                                   |
| Does A beat B; intervals, power, multiple comparisons, how to word a null         | `references/statistics-and-significance.md` | Before writing "better", "significant" or "no difference" |
| Planning or reporting repeated Runs, `--min-seeds`, diverged or disagreeing seeds | `references/seed-variance-protocol.md`      | Before launching seeds and before reporting a spread      |
| Building a results, ablation or LaTeX table                                       | `references/tables-from-runs.md`            | When a table compares Runs or a baseline                  |
| Ratings by people or by an agent judge                                            | `references/human-evaluation.md`            | Before designing, running or reporting a judged metric    |

## Workflow

- [ ] `node H/cli.mjs context --experiment <slug>` and `brief show --experiment <slug>`: question, primary metric, baseline, `min seeds`
- [ ] `node H/cli.mjs check --experiment <slug>`: read the seed, step and condition findings
- [ ] First look per Run: state, shape, last step; `organize --experiment <slug>` when `summary.json` is stale
- [ ] Name the unit (seeds or examples) and the statistic before computing anything
- [ ] Compute n, difference and interval; give the minimum detectable effect for a null; correct when there are more than ten comparisons
- [ ] Save the table or note under `.aster/experiments/<slug>/analysis/`, then `node H/cli.mjs analysis add --experiment <slug> --title "<what>" --file <path> --summary "<takeaway with n and interval>" --run <slug>/<run>`
- [ ] Each number that goes into the paper: `node H/cli.mjs claim add --text "<sentence>" --run <slug>/<run> --metric <m> --split <s>`; then `claim audit` and `claim scan`
- [ ] Tell the person what was compared, n, the difference with its interval, and end with a `Not checked:` list

## Gotchas

- The std of 2 or 3 seeds is itself uncertain (about 0.5 to 6 times the true std at 3 seeds). Print every seed value and do not call a 2-seed std a spread.
- `check` counts Runs whose config.json matches apart from `seed` (`stats.too-few-seeds`; identical reruns count as seeds). It skips failed Runs and Runs with no config.json, and it never tests a delta.
- A seed in a metric's `split` raises `run.seed-split`. Put seeds in the config and the Run name (`--name "C seed 42"`).
- A NaN printed by the script is not stored as a number, so a metric missing at a step can mean NaN.
- Best-of-k and tuning on the reporting split inflate the score (the best of 5 seeds sits about 1.2 stds above the mean). Report on fresh seeds.
- A per-example test on one checkpoint says nothing about retraining. Say which unit you used.
- For a percent metric write "points" for absolute differences ("+1.2 points"), not "+1.2%".
- `rate summary` agreement is a raw rate on shared samples, not kappa. Compute a chance-corrected figure yourself.
- `claim add` reads one value per evidence item and has no mean. A mean over seeds needs its own aggregate Run (see the seed-variance reference).

## Good / bad

Bad: "A beats B by 0.8."

Good: "A beats B by 0.8 points (95% CI -0.3 to 1.9; 5 seeds each, paired on seeds 42-46). Not distinguishable from noise; the minimum detectable difference at this n is about 1.5 points."

Bad: "The new loss has no effect (p = 0.21)."

Good: "No difference detected: -0.3 points (95% CI -1.4 to 0.8; 5 seeds per arm). Differences from -1.4 to +0.8 are not excluded, and equivalence was not tested because no margin was set."

## Recovery

- A file is missing or a Run is not `succeeded`: report its state (`run show`, `aster research log show --run <slug>/<run> --tail 40`) and analyse the others with that gap named.
- `claim add` refuses a value: fix the paper or the table, not the claim.
- `claim audit` exits 1 (`mismatch`, `missing-evidence`): fix each, or list it in your report.
- Too few seeds for the gain you need: report the achieved minimum detectable effect and label the claim. More Runs you decide on yourself go through `proposal add` as `aster-core` explains.
- Stop and ask the person when the unit of comparison is unclear, when equivalence is claimed without a margin, when seeds were shared with tuning, or when the baseline has several variants.

## Do not use when

- Plots, curves or diagrams, or writing the results paragraph: use `aster-figures` or `aster-writing`.
- Launching, waiting for or running an eval or training Run: use `aster-runs`. Planning which experiments to run: `aster-experiment-design`.
- Auditing claims already in the paper, integrity or reproduction conditions: use `aster-review`. Why a Run diverged or gave NaN: `aster-debug`.
