---
summary: Build a results table from metrics.jsonl at a matched step with a stated selection rule, then record and claim it.
when: You build, update or check a table that compares Runs, a baseline, ablations or seeds.
triggers:
  commands: ['analysis add .*--kind table', 'claim add', 'organize --experiment']
  paths: ['**/analysis/*.csv', '**/tables/*.tex', 'paper/**/*table*.tex']
  prompt:
    [
      results table,
      comparison table,
      main results table,
      compare runs,
      compare against the baseline,
      same epoch comparison,
      make a latex table,
      ablation table,
      which run is best,
      same step,
      is b behind,
      behind the baseline,
      matched step
    ]
  ko: [결과 표, 표로 정리, LaTeX 표, 베이스라인 비교, 런 비교]
---

<!-- Adapted for Aster from fcakyon/labrat plugin/skills/compare @d83dd28b (MIT, (c) 2026 Fatih Cagatay Akyon). Rewritten for Aster; ML sections are Aster's own. -->

# Results tables from Runs

`node H/cli.mjs` is the research harness (`H` is the parent folder of the path that `aster research harness-path` prints). A table is a claim for every cell, so each cell traces to a Run, a step and a selection rule.

## Why

The usual error is "A is 4 points behind the baseline" with A at epoch 11 and the baseline number from epoch 100. Others: a proxy metric (val loss, kNN) standing in for the downstream target, a best-step picked on the test split, shortcodes nobody can resolve later, and cell values copied from an agent's summary.

## Do

1. Use full Run names in every row (`imagenet-r50-baseline-bs256`, not `A`). List them with `node H/cli.mjs run list --experiment <slug>`.
2. Diff the configs of compared Runs: `diff <(jq -S . <a>/config.json) <(jq -S . <b>/config.json)`, with files under `.aster/experiments/<slug>/runs/<id>/`. Add a "differs in" column naming only those keys. `run show` gives commit and dirty flag; say when code differs.
3. Run `check --experiment <slug>` first. `compare.condition-mismatch` (fail: metric unit, aggregation, direction, dataset, dataset version, split or evaluator version differ) means the Runs are not comparable. `compare.step-mismatch` means last steps differ by more than 10%. `compare.baseline-missing` means the brief names no baseline.
4. Match the step. Slice the baseline at the compared Run's step from `metrics.jsonl` (`split == "val"` and `step == S`). With no exact row, take the nearest logged step and print both. Compare finished Runs at their last step only when training budgets match.
5. State one selection rule per table: `last` (default), `best`, or `step N`. Choose a step on val and read test at that step (`claim add ... --split test --select step --step <n>`); never choose a step on the split you report. The same rule applies to every row.
6. Keep proxy and downstream metrics in separate columns. When the downstream target was not measured, write "not run"; do not name a winner from a proxy.
7. Seeds: n per row; multi-seed rows show mean, s (ddof=1) and the interval; single-seed rows say "1 seed" and are not ranked against intervals. Differences to the baseline carry their own interval (seed-variance and statistics rules in `aster-analysis`).
8. Ablations: one delta per ablation against the baseline Run with its interval, ranked by size. Judge an interaction only if the combined Run exists.
9. Build from `metrics.jsonl` with a script saved beside the output (`.aster/experiments/<slug>/analysis/make_table.py`), never from a summary or by hand. Columns: full Run name, differs in, seeds n, step, selection, metric, delta vs baseline with interval, state. Add GPU hours from `run show` when cost matters.
10. Record it: `node H/cli.mjs analysis add --experiment <slug> --kind table --title "Main results" --file .aster/experiments/<slug>/analysis/results.csv --summary "<takeaway, n seeds, selection rule, step>" --run <slug>/<run>` with one `--run` per Run used; `--supersedes <id>` when it replaces an earlier table.
11. Back every printed number: `node H/cli.mjs claim add --text "<cell sentence>" --run <slug>/<run> --metric acc --split val --select last --format percent:1 --anchor 'tab:main'`. Use the format the table prints so `claim audit` finds it. A mean or std cell needs an aggregate Run (see the seed-variance rule). Then run `claim audit` and `claim scan`.
12. LaTeX-ready: generate the body from the CSV with booktabs (`\toprule`, `\midrule`, `\bottomrule`), the same decimals as `--format`, a `\label{tab:main}` for the claim anchor, and an arrow for metric direction in the header. Bold the best cell only when its interval excludes the runner-up's; otherwise bold both and say why. The caption states n seeds, "mean (s)", step and selection rule. Sentences around the table belong to `aster-writing`; plots belong to `aster-figures`.

## Don't

- Don't write "X is behind by 4 points" without the step.
- Don't write "X has converged" without printing its last 5 evaluation points.
- Don't call a run best when its metric was reduced differently (mean vs sum) or evaluated on another set.
- Don't treat a single-seed gap as definitive.
- Don't hand-type cells; a mistyped digit is what `claim audit` later reports as a mismatch.
- Don't run `aster research tokens` for a table; it reports token use, not results.

## Checklist

- [ ] `check` read; no `compare.condition-mismatch` left unexplained
- [ ] Baseline sliced at the same step; nearest-step substitutions printed
- [ ] Selection rule stated once; step chosen on val, reported on test
- [ ] Proxy and downstream apart; "not run" where missing
- [ ] n seeds per row; single-seed rows labelled
- [ ] Table generated by a saved script from `metrics.jsonl`
- [ ] `analysis add` with every Run; `claim add` for each printed number; `claim audit` exit 0

## Recovery

- Baseline has no row near step S: say so, compare at the last common step, and label it.
- `claim add` refuses a value: the paper or table is wrong, not the claim; regenerate the table.
- `claim audit` says `stale` after a Run was rerun: ask the person before `claim refresh --id <claim>`.
- Stop and ask the person when several baseline variants exist, when conditions differ (`compare.condition-mismatch`), or when the primary metric was logged with different definitions across Runs.
