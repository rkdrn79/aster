---
summary: Compare reported conditions (metric variant, shots, split, prompt, decoding, seed, revisions) with a Run's record.
when: A paper or table reports a score and you must check the Run used the same conditions, or a reproduced number differs.
triggers:
  commands: ['check --run', 'brief set .*--dataset-revision']
  paths: ['**/run.json', '**/results*.json']
  prompt:
    [
      same conditions as the paper,
      why does our number differ from the paper,
      acc vs acc_norm,
      check shots and metric variant,
      reproduction conditions,
      repro audit,
      formula matches the code,
      mean vs sum reduction,
      mmlu,
      shots and the metric,
      metric variant,
      formula in eq,
      match the loss code,
      mean or sum,
      differ from the paper,
      reports acc_norm,
      our log says acc
    ]
  ko: [논문 설정과 같은 조건, 재현 조건 비교, 논문 숫자와 달라, 수식과 코드 일치]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-repro-audit @2ab733f (MIT, (c) 2026 oh-my-hermes contributors) and fcakyon/labrat plugin/skills/paper-check @d83dd28b (MIT, (c) 2026 Fatih Cagatay Akyon). Generalised from one benchmark to a table of conditions; rewritten for Aster. -->

# Repro audit

Compare the conditions a number was reported under with the conditions its Run recorded. Work from local files; run no evaluator and fetch no model. `node H/cli.mjs` is the research harness (`H` is the parent folder of the path that `aster research harness-path` prints).

## Why

A displayed score is not evidence that conditions match. `acc` against `acc_norm`, 0-shot against 5-shot, another split, prompt template or revision produce gaps that read as a failed reproduction, or hide one.

## Do

1. Ask which metric variant is meant when it is not explicit (`acc` or `acc_norm`, exact match or F1, micro or macro). Never substitute one for another.
2. Read the record: `node H/cli.mjs run show <slug>/<run>`, the Run's `run.json` and `config.json` under `.aster/experiments/<slug>/runs/<id>/`, `aster research log show --run <slug>/<run> --grep 'shot|split|revision|temperature|prompt' --tail 40`, and `brief show --experiment <slug>`. Read the paper's setup and appendix lines.
3. Build one row per condition:

   Rows: metric variant and reduction; shots and how examples are picked; split and example count; prompt template (exact text); decoding (greedy or sampling, temperature, top-p, max new tokens, stop strings); seed or seeds; dataset revision; model or checkpoint revision; tokenizer; evaluator version and flags; answer extraction and normalisation. Recorded fields: `evaluation.datasetId`, `evaluation.datasetRevision`, `evaluation.split`, `evaluation.evaluatorRevision`, `metrics.definitions.<metric>.unit`, `.aggregation`, `.direction`.

4. Status is `equal`, `differs` or `unknown`. Unknown is not equal: a value missing on either side stays unknown.
5. Compare exact decimals with zero tolerance. A percent divides by exactly 100 (71.3% is 0.713); 71.3 and 71.33 differ. Do not round numbers into equality.
6. Never infer a revision from a model name or a date, completion (all N examples were scored) from a score existing, or normalisation from a metric name. Write "unknown" and ask for the file. Do not fill `brief set --dataset-revision` from memory.
7. An audit that finished is not "conditions match". Say `comparable` only when every row is `equal`; `not comparable` with the differing rows; otherwise `comparability unknown` with the unknown rows. Matching conditions do not show the science reproduces.
8. Formula against code, for each equation of the method: summation bounds against loop bounds; mean against sum reduction; normalisation factors and division by zero; gradient flow (`detach`, `no_grad`); hyperparameters in the text against config defaults; closed-API model id and call date against the Run record. Quote both sides with `path:line`.
9. `check --run <slug>/<run>` finds recorded-condition gaps itself: `compare.condition-mismatch` (fail) and `compare.condition-unknown` (info). Record what it cannot see with `quality add --check repro.condition-differs --layer integrity` and `--evidence '{"kind":"manifest","run":"<slug>/<run>","field":"evaluation.split"}'`.
10. Report the table, the counts of equal, differs and unknown, the verdict wording, and `Not checked:`.

Example:

- **Metric.** Paper (section 4.1): acc_norm. Record: `acc`. Status: differs.
- **Shots.** Paper (section 4.1): 5. Record: not recorded. Status: unknown.
- **Split.** Paper (section 4.1): validation. Record: `evaluation.split` = validation. Status: equal.

Verdict: not comparable (metric differs, shots unknown).

## Don't

- Don't run the evaluator, or download a model, to settle an unknown.
- Don't call two numbers equal because they are close.
- Don't copy raw result files into the report; quote the fields you need (they can hold local paths or tokens).
- Don't treat a Run registered with `new-run` as observed: its conditions are self-reported.
- Don't mix `acc` and `acc_norm`, or a fraction and a percent.

## Checklist

- [ ] Metric variant stated; no substitution
- [ ] One row per condition, each `equal`, `differs` or `unknown`, with a source for both sides
- [ ] Zero tolerance; percent divided by exactly 100
- [ ] No revision, completion or normalisation inferred
- [ ] Verdict is `comparable`, `not comparable` or `unknown`; never "verified"
- [ ] Formula checks quote paper and code

## Recovery

- The record lacks conditions: ask the person for the evaluation command or log; if they want a new Run, it goes through `run exec` (see `aster-runs`).
- Several Runs match the paper's table row: list them; do not pick one.
- Stop and ask the person when the paper never states a condition, when conditions differ on a headline comparison, or when the baseline's numbers come from another paper.
