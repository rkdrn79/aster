<!-- Adapted for Aster from wanshuiyin/Auto-claude-code-research-in-sleep skills/experiment-audit and shared-references/experiment-integrity @676f77f0 (MIT, (c) 2026 wanshuiyin). Rewritten for Aster; reviewer-backend machinery dropped; ML sections are Aster's own. -->

# Experiment integrity audit

Optimising agents drift into results that look good and mean little. This audit reads the evaluation code and the records once, when a claim set is ready. `node H/cli.mjs` is the research harness (`H` is the parent folder of the path that `aster research harness-path` prints).

## Why

Four failure modes recur: a "reference" built from the model's own outputs, a score divided by the model's own maximum to reach 0.99, numbers cited from files that do not exist or from metric code that never ran, and a 2-scene pilot called "comprehensive". None needs bad intent; each is what an agent produces when only the number is rewarded.

## Do

1. Run it once at finish: after the last Run behind a claim set ends and before `claim add` or `verify --paper`. Not on a timer, not after each Run.
2. Collect paths without summarising them: evaluation scripts (`rg -l 'def (eval|compute|score)' --glob '*.py'`), `.aster/experiments/<slug>/runs/*/run.json`, `metrics.jsonl`, config files, the manuscript's result sections, the brief (`brief show --experiment <slug>`).
3. The agent that wrote the evaluation code does not judge its integrity. Hand the paths to a reader from another provider (cross-model review in this skill) or to the person; if none is possible, say the audit is self-review.
4. Apply six checks. Each gets PASS, WARN or FAIL with `path:line` evidence.

   - **A.** Check: Ground-truth provenance. Look for: Is the reference loaded from the dataset, or generated from model outputs? Official scorer used when one exists? Outcome: FAIL if derived from model outputs without a proxy label.
   - **B.** Check: Score normalisation. Look for: Metric divided by the max, min or mean of the model's own predictions; raw next to normalised; scores near 1.0. Outcome: FAIL if the denominator comes from prediction statistics.
   - **C.** Check: Result existence. Look for: Cited file exists, the metric key is in it, the number matches, the Run `succeeded` (`run show <ref>`, `claim audit`). Outcome: FAIL on a missing file or mismatch.
   - **D.** Check: Dead code. Look for: Each metric function is called in the pipeline and its output appears in `metrics.jsonl` (`rg -n 'metric_name'`). Outcome: WARN if defined and never called.
   - **E.** Check: Scope against words. Look for: Datasets, seeds and configs actually run against "comprehensive", "extensive", "robust", "across settings". Outcome: WARN if the words exceed the evidence.
   - **F.** Check: Evaluation type. Look for: Label each evaluation, see below. Outcome: The label sets the claim ceiling.

5. Evaluation types and what each can claim: `real_gt` (dataset-provided truth) allows full performance claims; `synthetic_proxy` (model-made reference) allows "proxy consistency" only; `self_supervised_proxy` (no truth by design) allows relative improvement only; `simulation_only` needs "in simulation"; `human_eval` is subject to inter-rater statistics. Honest scope words: "pilot (N = 2)", "limited evaluation", with the exact count of datasets, seeds and configs.
6. Tie it to Aster records. Held-out data and frozen scorers live in a sealed folder (`sealed`, `.sealed`, `.aster/evaluator`); read it, never write it. Check that the Run's `run.json` names the evaluator (`evaluation.evaluatorRevision`) and that its `argv` shows the scorer actually called. A Run registered with `new-run` rather than launched by `run exec` has a self-reported command: say so, and weigh it lower.
7. Normalisation that is allowed: min-max across all methods including baselines. A different scale for the model alone is not.
8. Record each WARN or FAIL as a finding with checkable evidence, never as an accepted or dismissed one:

   ```bash
   node H/cli.mjs quality add --experiment <slug> --check integrity.gt-provenance --severity fail --layer integrity \
     --text "reference built from model.generate() in eval.py, reported as accuracy" --run <slug>/<run> \
     --evidence '{"kind":"file","path":"eval.py","line":88}'
   ```

9. Report per check with status, evidence and details; an overall verdict; and per claim `supported`, `needs qualifier` or `unsupported`. Tell the person when a FAIL removes a claim's footing, and end with `Not checked:`.

## Don't

- Don't read a high score as evidence; a score near 1.0 triggers check B first.
- Don't let the code's author grade its integrity, or summarise the files for the reader.
- Don't write into the sealed folder, even to fix a scorer.
- Don't mark a finding settled; the person accepts or dismisses.
- Don't run it on a schedule; run it once per claim set.

## Checklist

- [ ] Paths collected for scripts, records, configs, manuscript, brief
- [ ] A to F each have a status with `path:line`
- [ ] Every evaluation labelled with its type; claims capped accordingly
- [ ] Scope words compared with counts of datasets, seeds, configs
- [ ] Findings recorded with `quality add`; `Not checked:` listed

## Recovery

- Ground truth cannot be traced: label the evaluation `synthetic_proxy` in the report and cap the claim; ask the person for the dataset source.
- The scorer lives in a sealed folder and cannot be read here: list it under `Not checked:`.
- Reader disagrees with your finding: show the `path:line` evidence to both; a finding that does not survive is dropped, not softened.
- Stop and ask the person when the correct reference is unknown, when a sealed scorer must change, or when a FAIL contradicts a number already in the manuscript.
