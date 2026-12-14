---
summary: 'Plan and write the appendix: what moves there, how the main text points to it, and where its numbers come from.'
when: 'Writing or restructuring the appendix, moving material out of the main text, or filling a hyperparameter or implementation table.'
triggers:
  paths:
    [
      '**/sections/*appendix*.tex',
      '**/appendix*.tex',
      '**/*supplement*.tex',
      '**/sections/*implementation*.tex'
    ]
  kinds: [appendix, supplementary, supplement]
  prompt:
    [
      appendix,
      supplementary material,
      move to the appendix,
      implementation details,
      hyperparameter table,
      proof in the appendix,
      extra experiments,
      training details
    ]
  ko: [부록, 보충 자료, 부록으로 옮겨, 하이퍼파라미터 표, 구현 세부]
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing phase5-paper-drafting (Step 5.9 and Page Budget Management) @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors); rewritten for Aster. -->

# Appendix

## Why

Most ML venues leave the appendix unlimited, so it is where detail goes so the main text can argue. In the writing bench's 18 anatomies, about 30% of what the code does appeared in neither the method nor the main text: of roughly 235 code symbols mapped, 27 went to the appendix and 38 were omitted. The failures are the reverse of that triage: critical evidence that lives only in the appendix, code names leaking into main prose, hyperparameters typed from memory, and file paths that identify the authors in a blind submission.

## Do

1. **Sort by what the argument needs.**

| Goes to the appendix                                                                              | Stays in the main text                                                           |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Full proofs and derivations (main text states the theorem and a sketch)                           | The operation that carries the idea, and the one value that matters              |
| Extra experiments: ablations, scaling curves, per-dataset breakdowns, sensitivity                 | The main comparison and the ablation that supports each claimed design choice    |
| Implementation details: full hyperparameter tables, schedules, hardware, seeds                    | Invariants that make a claim true (zero-initialised B so the update starts at 0) |
| Dataset documentation: collection, annotation, licence, preprocessing                             | A one-line pointer with the headline number                                      |
| Exact prompts and evaluation templates for LLM-based methods                                      |                                                                                  |
| Human evaluation: interface screenshots, instructions, compensation, ethics approval (anonymised) |                                                                                  |
| Extra figures: per-task breakdowns, trajectories, failure cases                                   |                                                                                  |

2. **Triage code detail.** Architecture detail, augmentation probabilities, schedules, preprocessing tricks and all hyperparameters go here. Flags, modes, dtype, device and distributed code, logging, clamps and library call names go nowhere.
3. **Fill tables from the Run, not from memory.** Read what the Run's manifest recorded (command, configuration, launch commit) with `node H/cli.mjs run show <slug>/<run>`, and name the code commit you read. A value the Run does not record becomes `\todo{evidence: ...}`, not a guess.
4. **Give every appendix number a source.** A result number from a Run goes through `node H/cli.mjs claim add ...` right after you write it. A configuration value that is not a result is waived on its line: `% writing-check: allow WC-NUMBER hyperparameter from the Run config`. A waiver with no reason raises WX-WAIVER.
5. **Structure it.** `\appendix`, then one `\section` per topic (lettered by the template). The main text points to each appendix item where the argument needs it: "Table 5 (Appendix B)" through `\cref{tab:hparams}`, never a bare "see appendix". A float nobody refers to is an error (WF-UNREFERENCED) in a full manuscript.
6. **Keep the main paper self-contained.** Reviewers need not read the appendix. The evidence for each headline claim is in the main text; the appendix extends it.
7. **Cut pages without losing the argument.** In this order: proofs to the appendix, per-dataset breakdowns, hyperparameter sweeps, then merged tables or subfigures, condensed related work, qualitative examples last. Each moved item leaves one sentence and its headline number behind. Do not shrink fonts or margins, use `\vspace` tricks, or drop a section the venue requires.
8. **Check blind-review hygiene.** No `/home/<user>/` or `/Users/<name>/` paths, author names in licence headers or code listings, institution URLs or watermarks. The full audit is in the submission references.

## Do not

- Put the only evidence for a claim in the appendix.
- Paste code, flags or file names into appendix prose; describe the operation, and give the value in a table.
- Re-run or re-measure to fill a table. A missing value is reported, not produced.
- Report an appendix number that differs from the main text's by rounding or setting.

## Checklist

- [ ] Every appendix float and section is referenced from the main text with `\cref`.
- [ ] Each hyperparameter matches `run show` for the Run it belongs to, and the code commit is named.
- [ ] Result numbers have claims; configuration values carry a reasoned `% writing-check: allow WC-NUMBER` waiver.
- [ ] No claim depends on appendix material alone.
- [ ] No absolute path, author name or institution URL appears in the appendix source.
- [ ] `node H/cli.mjs writing check --file <tex>` shows no WF-UNREFERENCED or WF-REF-UNDEFINED.

## Recovery

- The Run does not record a hyperparameter: list it in the hand-off as missing and ask the person; do not infer it from code defaults.
- A moved result now has no pointer in the main text: restore one sentence with the number and `\cref`, then rerun `writing check`.
- `claim audit` reports a `mismatch` on an appendix number: fix the paper to the recorded value.
