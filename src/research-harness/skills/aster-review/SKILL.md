---
name: aster-review
description: 'Audits evidence before it is reported: claims, experiment integrity, reproduction, done-checks, cross-model review. Use before reporting or citing results, or to review a plan or draft with another model (리뷰, 재현, 검증). Not for answering reviewers (aster-rebuttal) or editing paper text (aster-writing).'
metadata:
  display-name: Aster review
  short-description: Audit claims and review with another model
---

# Review

Follow `aster-core` too: `H` below is the harness folder it explains.

Check evidence before anyone reports it: claims against Runs, evaluation code against its records, a plan or draft against an independent reader, and "done" against observed checks. This skill reads and reports; it does not start an agent, rerun training, or approve a scientific conclusion.

## Rules

1. Read the `verdict` of `verify`, not its exit code. Exit code 0 does not mean verified, and `checks_clear` only says the automated checks found no open issue; it is not proof, replication or endorsement.
2. Report in three parts: observed evidence (Run refs, values, conditions, `path:line` sources), unresolved checks (finding ids, missing information), bounded conclusion (what can and cannot be said). End with `Not checked:`, one reason per entry.
3. Observed means a command and its output, or a file with `path:line`. An agent's earlier summary, a plan, or "should pass" is not observed. Unknown is not equal and not empty.
4. Deterministic existence checks (files, Runs, steps, claims) run before any model judgment.
5. Record problems with `quality add` and evidence the harness can check. Never accept, dismiss or resolve a person's finding, and never set a conclusion; the person does.
6. A reviewer is not the author: use another provider and a fresh context that gets only the paper and result files. A different reader verifies each finding, because about one in ten does not survive checking.
7. The claim type sets the evidence: improvement needs a baseline, causal an isolating ablation, generalisation varied conditions. A `partial` verdict is never rounded up to `yes`.
8. A done claim needs a verbatim command, exit status, scope and freshness; a fix needs a witness that failed before it. Results and checkpoints are generated paths: regenerate through `run exec`, never edit them.
9. Sealed folders (`sealed`, `.sealed`, `.aster/evaluator`) are read-only for agents.
10. State a result no higher than its evidence stage (`aster research evidence <experiment>/<run>`, or `claim:<id>`; shown as `Run · measured`). The stage is computed from records: `reported` needs an exit `run exec` captured itself, `measured` metrics data, `verified` a passing `claim audit`; a claim reaches `audited` only on Runs that are at least `measured`. "Reproduced", "significant" and "confirmed" are for `verified` or `audited` only; below that, name the stage. `stale` means the Run's record or metrics changed after verification: re-audit, and `claim refresh` only with the person's approval.
11. Run the integrity audit once, when a claim set's Runs have finished, not on a timer. Ask for a cross-model review at a decision point (before a spend, a submission), not after every edit.

## Route

Open a reference as `references/<topic>.md` beside this file, or run `aster skills get aster-review --reference <topic>`.

| Situation                                                                        | Reference                                  | When                                                                    |
| -------------------------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------- |
| Report a Run result, compare Experiments, or cite numbers in the manuscript      | `references/claims-audit.md`               | Before any result or manuscript number is reported                      |
| Evaluation code or scores look too good; claims are about to be written          | `references/experiment-integrity-audit.md` | Once, when a claim set's Runs have finished                             |
| Another model should review a plan, draft or result set; red-team; kill-argument | `references/cross-model-review.md`         | Before a GPU spend, a submission or a rebuttal                          |
| A paper's conditions must match a Run's; a reproduced number differs             | `references/repro-audit.md`                | When metric variant, shots, split, prompt, decoding or revisions matter |
| Someone says fixed, verified, passing or done                                    | `references/verification-before-done.md`   | Before accepting or repeating such a statement                          |

## Workflow

- [ ] `node H/cli.mjs context --experiment <slug>` and `brief show --experiment <slug>`: question, primary metric, baseline, evaluation split and revision, and what is missing
- [ ] `node H/cli.mjs verify --experiment <slug> --json` (add `--run <experiment>/<run>`; add `--paper` before manuscript numbers); quote `verdict`
- [ ] `node H/cli.mjs claim audit` (exit 1 on `mismatch` or `missing-evidence`) and `claim scan`; fix or list each finding
- [ ] Trace each number: manuscript sentence, claim, Run, `metrics.jsonl` line; open the raw file for claims that matter
- [ ] Grade each claim by type (`yes`, `partial`, `no`) and name the missing evidence for `partial`
- [ ] Open the reference the Route table names for integrity, cross-model, repro or done-check work
- [ ] Record each new problem: `node H/cli.mjs quality add --experiment <slug> --check <kind> --severity warn --text "<problem>" --run <slug>/<run> --evidence '{"kind":"file","path":"<file>","line":<n>}'`
- [ ] Report observed evidence, unresolved checks, bounded conclusion, then `Not checked:`

## Gotchas

- Only `blocked` exits 1. `needs_review`, `insufficient_evidence` and `checks_clear` all exit 0.
- `--paper` scans the whole manuscript even when `--experiment` scopes the Run findings, and its unbacked-number candidates are heuristic: inspect them by hand.
- A project with no Runs gives `insufficient_evidence`. A Run that is running or in an unknown state is reported as that state, not as a result.
- `claim audit` also reports `stale` (the metrics file changed after the claim). `claim refresh --id <claim>` only when the person accepts the new results.
- A user-accepted finding is an acknowledged limitation, not a correction. A dismissed finding does not prove the issue never existed.
- A successful process exit is evidence of execution, not of model quality.
- An audit or evaluation that finished is not "conditions match". `acc` and `acc_norm`, and a fraction and a percent, are never interchangeable.
- A launch outside `run exec` leaves no Run; the stop hook rule `stop-with-unregistered-run` notes it. Register it with `new-run`.
- `aster research model resolve ... --category review-cross` exits 1 when the chain is used up: report that no reviewer is available.

## Good / bad

Bad: "verify exited 0, so the results are verified."

Good: "Observed: `verify --experiment lr-sweep --paper --json` gave verdict `needs_review`, exit 0; `claim audit` 14 verified, 1 stale (c7, Run lr-sweep/c-seed-43 was rerun). Unresolved checks: c7; `claim scan` found 0.912 in Table 2 with no claim. Bounded conclusion: 14 of 16 printed numbers trace to Runs; none says the gain is real, because 3 seeds were run and the baseline Run differs in evaluator revision. Not checked: held-out leakage, seeds 44-46 (still running)."

Bad: "The evaluation looks leaky."

Good: "`eval.py:88` builds the reference from `model.generate()`, so it is a `synthetic_proxy`; `paper/main.tex:212` reports it as accuracy."

## Recovery

- `verify` returns `blocked`: read the findings, fix what is yours, and list the rest with ids; do not report a result.
- A cited file, Run or step is missing: say so and stop grading that claim; do not infer the value.
- `quality add` refuses the evidence: the value or line disagrees with the file; read it again.
- `model resolve` exits 1 or no second provider exists: report "same-provider review" or that none was possible.
- Stop and ask the person when a claim needs a Run that does not exist, when the baseline is ambiguous, before `claim refresh`, or when a finding changes what the paper may say.

## Do not use when

- Answering reviewers' comments or drafting a rebuttal: use `aster-rebuttal`.
- Editing, tightening or fixing the grammar of paper text: use `aster-writing`. Statistics and results tables: `aster-analysis`.
- A bug-hunting code review of a diff, or finding why a Run diverged or gave NaN: ordinary coding review, or `aster-debug`.
