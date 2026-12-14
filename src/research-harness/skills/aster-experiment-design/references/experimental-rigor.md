---
summary: 'Per-method audit of what was actually trained: splits, overfitting check, loss, metric, baselines, versions, seeds.'
when: A plan builds on trained methods (existing Runs, a draft, a rebuttal) and you want a rigor input for the pre-mortem.
triggers:
  prompt:
    [
      experimental rigor,
      per-method audit,
      train validation test split,
      overfitting diagnosis,
      is the setup complete,
      which methods were trained,
      reproducibility details,
      loss and metric stated,
      for each model we trained,
      actually trained,
      overfitting is checked,
      overfitting check
    ]
  ko:
    [
      실험 엄밀성,
      학습 방법별 점검,
      학습 검증 테스트 분할,
      과적합 진단,
      재현성 세부사항,
      과적합,
      검증 세트,
      학습한 방법마다
    ]
---

<!-- Adapted for Aster from EricssonResearch/academic-writing-review experimental-rigor @1082254c (MIT, (c) 2026 Ericsson AB); its criteria adapt Alexander Jung's MIT thesis guide (c) 2023. Rewritten for Aster; ML sections are Aster's own. -->

# Experimental rigor: a per-method audit

Audit each method that was actually trained, not the work as a whole. The result is an input to the pre-mortem and to the plan, not a grade.

## Why

A global sentence such as "we used 80/10/10 splits" hides the one method with no validation set. Checking per method, with a verdict for each, catches the method whose setup is incomplete while the others are fine.

## Do

1. Enumerate the methods actually trained. Leave out methods only named in related work. Include baselines that were run, and treat an ablation or variant with its own setup as a separate entry. Record name, where it is introduced and one line on what it is.
2. For each method give a verdict (`PASS`, `FAIL` or `UNCLEAR`) on: how the training set was built (size, source, preprocessing, split ratio); the validation set used for tuning and early stopping, separate from test; the test set; and the overfitting diagnosis on the right split (train against validation or test curves, or the generalisation gap). A closed-form method with one knob can pass with a stated reason.
3. Check the training loss and the evaluation metric are both stated; they can differ (train on cross-entropy, report accuracy). Check baselines against prior work or a simple heuristic, and pseudocode for a new algorithm.
4. Check reproducibility details: library and version, GPU model and count, stopping criteria and tolerances, seeds or a spread over N runs.
5. Tag each finding by kind. `defect`: what is written is wrong. `gap`: something required is absent, and the work may be fine. `risk`: the claim outruns its evidence. Rank by cost to a reader: no train or test split stated for a trained method, or training too thin to reproduce (highest); no validation set, no overfitting diagnosis, no loss stated; missing baselines or pseudocode; unreported versions, hardware or tolerances; unreported seed or spread (lowest).
6. Quote the exact text or note its absence before you comment, and give a total with its denominator (findings per method), since a long manuscript accrues more findings at equal quality.
7. Verify each finding against the code, the data or the source before you report it: about one finding in ten does not survive that check. A report is a list of defects to check, not a grade.
8. Output a table, one row per method: Method | Train | Val | Test | Diagnosis | Loss stated, then a verdict on baselines, on pseudocode and on reproducibility, and one sentence on whether a reader could reproduce every trained method from the text.
9. Feed the pre-mortem: give the table to R1 and R3 with their briefs. Map each `FAIL` to the plan: splits to `datasets[].splits`, a missing validation set to `hyperparameters.selectionSplit`, no diagnosis to an `analysis` entry, no stated loss or metric to `metrics`, missing baselines to `baselines`, versions and hardware to `protocol` and `costMeasurements`, seeds to `statistics`.

## Don't

- Do not edit the author's text or code while auditing; report findings with the corrected wording for the person to paste.
- Do not write about the author ("you forgot", "the authors failed"); describe the artifact and what it costs a reader.
- Do not soften a missing split into a suggestion, and do not manufacture a finding for a method whose setup is complete.
- Do not audit methods that were only cited.
- Do not turn this into a holistic review or a statistics audit; power analysis and multiple-testing belong to `aster-analysis`, claim checks to `aster-review`.

## Checklist

- [ ] The method list was built from what was trained, with baselines and variants.
- [ ] Every method has a verdict on train, validation, test, diagnosis and loss.
- [ ] Each finding is tagged `defect`, `gap` or `risk`, quotes the text, and was checked against the source.
- [ ] Each `FAIL` row maps to a plan field or a pre-mortem input.

## Recovery

- The text does not say how a split was made: mark `UNCLEAR`, not `FAIL`, and ask the person or read the config and code.
- A finding does not survive the check against the code: drop it and note that it was checked.
- Too many findings for one screen: rank by cost to a reader and show the highest per method first.
- Stop and ask the person when the training code is unavailable, when a trained method has no recorded Run to check against, or when a finding would change a claim they have already written.
