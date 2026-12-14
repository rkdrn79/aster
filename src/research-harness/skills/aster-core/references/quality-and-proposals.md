---
summary: verify and check before reporting a result, quality add with evidence, rate add, and proposal add for Runs you decide on
when: you report an Experiment result, record a finding, rate samples against a rubric, or propose a Run
triggers:
  commands:
    [
      '(?:cli\.mjs|aster research)\s+(?:quality\s+(?:add|resolve|list)|rate\s+add|proposal\s+add|check\b|verify\b)'
    ]
  prompt:
    [
      quality check,
      finding,
      rubric,
      propose a run,
      report the result,
      record a finding,
      rate the samples,
      rerun proposal
    ]
  ko: [품질 검사, 결과 보고, 루브릭, 런 제안, 재실행 제안]
---

<!-- Original Aster text, moved from the track skill's Quality checks and proposals section. -->

# Quality checks and proposals

Read it before reporting an Experiment result, recording a finding, rating samples, or proposing a Run.

## Why

A result reported without the evidence gate reads as proof to the next reader. The gate, the findings and the proposal path keep what you claim tied to files the harness checked, and keep decisions with the person.

## Do

Before reporting an Experiment result, run `verify --experiment <slug> --json`; before presenting manuscript results, add `--paper`. The read-only gate combines catalog validation, open rule and recorded findings, Run states, claim audit, and a heuristic scan for unbacked numbers. Read the returned finding IDs and evidence, then inspect the cited files. `checks_clear` means these automated checks found no open issue; it does **not** validate the hypothesis, the statistical analysis, or the model outputs. `needs_review` and `insufficient_evidence` must be reported with the missing evidence. A `blocked` result exits 1; investigate it before making a result claim. Do not turn a dismissed finding into proof that the issue never existed.

`brief show --experiment <slug>` gives the Experiment's question, primary metric, baseline, rubric, and agent policy. Before you report results, run `check --experiment <slug>` (exit 1 on a `fail`) and `quality list --experiment <slug>`; address each open finding or name it in your report.

Record a problem only judgment finds (leakage, a train/val gap, a wrong split, an unfair baseline) as a finding with evidence the harness can check:

```bash
node H/cli.mjs quality add --experiment <slug> --check eval.split-leak --severity warn \
  --text "<the problem and why it matters>" --run <slug>/<run> --created-by agent \
  --evidence '{"kind":"log","run":"<slug>/<run>","fromLine":812,"toLine":830}'
```

Evidence kinds are `metric` (run, metric, split, step), `log` (run, fromLine, toLine), `file` (path, line), `manifest` (run, field), `sample` (run, sampleId), and `claim` (claim). The harness fills in values and excerpts and refuses a value that disagrees. Never mark a finding `accepted` or `dismissed`; the user does. Mark your own finding settled by a later Run with `quality resolve --id <id> --status resolved --by agent --note "<that Run>"`.

To judge outputs against the brief's rubric, record each sample with `rate add --experiment <slug> --sample <id> --run <ref> [--against <ref>] --verdict good|bad|unsure|a|b|tie --rubric <path> --judge-model <your model ID> --by agent`. It never replaces a person's rating.

A Run the user asks for in the conversation is launched directly with `run exec` as above. A Run you decide on yourself (a rerun or fix suggested by a review, a triage, or your own analysis) is proposed instead:

```bash
node H/cli.mjs proposal add --experiment <slug> --title "<what changes>" --rationale "<why, with finding IDs>" \
  --command 'node H/cli.mjs run exec --preflight --experiment <slug> --name "<what changes>" -- <command>' \
  [--config-changes '{"lr":"1e-4"}'] [--finding <id>] [--run <slug>/<run>]
```

Under the default `proposals: approval`, end your turn and wait: the user approves or rejects it in Aster, and the approval arrives in your conversation as a message. Then launch exactly that command and record `proposal launched --id <proposal> --run <new ref>`. Under `budgeted`, the aster-research-loop budget applies; under `off`, only describe reruns. Never run `proposal decide`. Add `--needs-code` when the Run needs a code change (the Experiment-agent reference of `aster-core` explains the handoff).

## Don't

- Do not mark a finding `accepted` or `dismissed`, and never run `proposal decide`; the person decides in Aster.
- Do not treat `checks_clear` as proof of the hypothesis, the statistics or the model outputs.
- Do not record a finding without evidence the harness can check, and do not duplicate a rule finding.
- Do not launch a Run you decided on yourself without a proposal (under `approval`).

## Checklist

- [ ] `verify --experiment <slug> --json` ran (with `--paper` before presenting manuscript results) and its `verdict` was read.
- [ ] `check --experiment <slug>` and `quality list --experiment <slug>` were read; each open finding is addressed or named in the report.
- [ ] Each finding you added carries evidence of kind `metric`, `log`, `file`, `manifest`, `sample` or `claim`.
- [ ] A proposed rerun states why, with finding IDs, and its exact `run exec` command.

## Recovery

- `blocked` (exit 1): investigate before any result claim; list the finding IDs and the missing evidence in the report.
- The harness refuses an evidence value: fix the evidence JSON to what the files say; do not force it.
- The person rejected a proposal: do not relaunch it; record what you learned in the state note.
- Stop and ask the person when a finding needs a decision (accept, dismiss) or a rerun needs compute they have not approved.
