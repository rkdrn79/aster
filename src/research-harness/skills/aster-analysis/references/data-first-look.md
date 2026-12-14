---
summary: Print shape, dtypes, nulls, duplicates and ranges of Run metrics before any claim, and log how many slices you tried.
when: You are about to describe, compare or summarise numbers from Runs, summary.json, a table or a log.
triggers:
  commands: ['analysis (add|list)', 'organize --(run|experiment)', 'run show', 'research log show']
  paths: ['**/metrics.jsonl', '**/summary.json', '.aster/experiments/*/analysis/**']
  prompt:
    [
      summarize these results,
      what do the metrics show,
      look at the run data,
      anything odd in the results,
      results look suspicious,
      analyze the metrics,
      describe the runs,
      per-seed table,
      summarize what these,
      runs show,
      looks odd,
      anything odd,
      first look,
      before i write,
      metrics.jsonl,
      per-seed
    ]
  ko:
    [
      결과 분석,
      메트릭 요약,
      데이터 먼저 확인,
      결과가 이상해,
      이상치,
      이상한 값,
      데이터부터,
      먼저 확인
    ]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-data-analysis @2ab733f (MIT, (c) 2026 oh-my-hermes contributors). Rewritten for Aster; ML sections are Aster's own. -->

# First look at the data

Read the Runs' own records and print their shape before you say anything about them. `node H/cli.mjs` is the research harness (`H` is the parent folder of the path that `aster research harness-path` prints).

## Why

Numbers read by eye or copied from an earlier summary look observed and are often wrong: a metric logged only on val, a Run that stopped at step 3,000, two rows for one step, a NaN that was dropped from the file. A gap between two groups then gets reported with no n, no interval, and no mention of the other slices that were tried before this one.

## Do

1. Frame it: `node H/cli.mjs context --experiment <slug>` lists Runs with state and last/best metrics; `brief show --experiment <slug>` gives the question, primary metric, baseline and `min seeds`.
2. Read each Run's state before its numbers: `run show <slug>/<run>`. For a Run that is not `succeeded`, `aster research log show --run <slug>/<run> --tail 40 --grep 'NaN|nan|Traceback|out of memory'`. Report a running or failed Run as such; never average it in.
3. Load with code and print, before any claim. `metrics.jsonl` has one object per line: `step`, `split`, `timestamp`, `metrics` (name to value).

   ```python
   import json, pandas as pd
   df = pd.json_normalize([json.loads(l) for l in open(path)])   # columns metrics.acc, ...
   print(df.shape); print(df.dtypes); print(df.isna().sum())
   print("duplicate (split, step):", df.duplicated(["split", "step"]).sum())
   print(df.groupby("split")["step"].agg(["count", "min", "max"]))
   print(df.filter(like="metrics.").describe().loc[["min", "max"]])
   ```

   Read the output for: split names that look like seeds, a last step far below the others, duplicate rows, a metric present on one split only, values outside the metric's range (accuracy above 1 or 100, negative loss).

4. A NaN or Infinity printed by the script is not stored as a number, so a metric missing at a step can mean NaN. `check` reports it as `run.non-finite`; the log digest lists a `nan` hit with a line number.
5. `summary.json` (written by `organize`) holds `state`, `exitCode`, `primary.last` and `primary.best`, `baseline.delta`, finding counts and `outputs.samples`. Run `organize --experiment <slug> --json` after attaching outputs so it is fresh.
6. Count the slices. Write down how many splits, seeds, metrics, checkpoints and subsets you looked at and which one you report: "1 of 12 metrics" is a different claim from "the metric".
7. Check the headline in its major subgroups (each seed, each dataset or domain, each tag in `outputs.jsonl`). Say whether the aggregate holds in each or one subgroup carries it.
8. Keep association apart from cause. Runs that differ in several config keys show an association. Write "caused" only for a one-factor change (an isolating ablation) or a randomised assignment.
9. Record the look: `node H/cli.mjs analysis add --experiment <slug> --title "<what>" --file .aster/experiments/<slug>/analysis/first-look.md --summary "<takeaway, n, what was not checked>" --run <slug>/<run>`. The kind follows the extension (csv, tsv, json: table; md, txt: note; png, jpg: figure). Numbers that go into the paper then get `claim add` (see `aster-core`).

## Don't

- Don't quote a number from an agent's summary, a dashboard screenshot or memory; read it again from `metrics.jsonl`.
- Don't edit `metrics.jsonl` or `summary.json` to remove a bad row; filter it in your analysis code and say so.
- Don't average Runs in different states, with different configs, or from different steps.
- Don't write "significant" without a test, n and an interval.
- Don't choose the slice after seeing the numbers without saying so.

- **"The summary already says val acc 0.91"**: The summary points at the record; `metrics.jsonl` is the record.
- **"Three rows, I can eyeball it"**: Eyeballed numbers are not command output; print them.
- **"The trend is obvious"**: State n, the spread and the slices tried, or it is an impression.

## Checklist

- [ ] State of every Run read; non-succeeded Runs named, not averaged
- [ ] Shape, dtypes, null count, duplicate rows and min/max printed for each file used
- [ ] Last step per Run compared; step mismatches noted
- [ ] Slices tried counted and stated
- [ ] Headline checked per seed and per major subgroup
- [ ] Causal wording only for a one-factor change
- [ ] `analysis add` recorded with a one-sentence takeaway

## Recovery

- `metrics.jsonl` missing or empty: read `run show` and the log digest; report "no metrics recorded" with the Run state, do not reconstruct values from the log by eye.
- Rows disagree with `summary.json`: run `organize --run <ref> --json` once and re-read; if they still differ, trust `metrics.jsonl` and tell the person.
- A look turns up a defect (leakage, wrong split, unfair baseline): record it with `quality add` and evidence (`aster-core` explains how), then continue the analysis with the defect named.
- Stop and ask the person when the Runs' configs differ in unknown ways, when the primary metric is undefined in the brief, or when fewer than two Runs exist for a comparison they asked for.
