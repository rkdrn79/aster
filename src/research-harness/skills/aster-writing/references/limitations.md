---
summary: Write an honest limitations section from the experiments and open findings, scoped to the evidence.
when: Writing or revising the limitations section, or the paragraph where the paper says where the method fails.
triggers:
  paths:
    - '**/sections/*limitation*.tex'
    - '**/*limitations*.tex'
  kinds:
    - limitations
    - limitation
  prompt:
    - limitations section
    - limitation paragraph
    - where the method fails
    - failure cases
    - threats to validity
    - known weaknesses
    - scope of the claims
    - where does our method fail
    - cases where we lose
    - where we lose
    - sections/limitations.tex
  ko:
    - 한계
    - 한계점
    - 제한 사항
    - 한계 섹션
    - 실패 사례
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing phase5-paper-drafting (Step 5.7) @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors); rewritten for Aster. -->

# Limitations

## Why

Venues ask for a limits section, and reviewers are told not to penalise honest limits. Naming a weakness first also takes the objection away from the reviewer. Strong papers state where the method loses and give a cause (ViT on mid-sized data, DDPM's likelihoods). Naive drafts either have none or fill the section with boilerplate no experiment backs ("may not generalise to all domains"), which reads as filler and still contradicts nothing.

## Do

1. **Collect candidates from records, not imagination.**
   - The experiments: losses, ties, regimes where the method does not win, gains inside the seed spread.
   - The skeleton's `LOSES` line: `node H/cli.mjs writing skeleton get --section intro` (the optional lines live in any section's skeleton).
   - `node H/cli.mjs verify --paper --json` (read-only): open findings, and findings the person accepted. An accepted finding is an acknowledged limitation, not a correction, so it belongs here or in the results.
   - `node H/cli.mjs claim audit`: claims that are `missing-evidence` or backed only by `--supporting` runs mark where the evidence stops.
   - Anything the person said in the chat or in their notes.
2. **Write each limitation as four things.** What the method assumes or where it fails; a pointer to where that is shown (`\cref{tab:small}`) or "not tested"; a cause, hedged ("we attribute", "this suggests"); and which claims still hold as scoped.
3. **Scope claims elsewhere instead of softening them here.** When a limit narrows a claim, the abstract and introduction carry the narrower scope ("on 14 of 16 tasks"); the limitations section does not pile hedges on a measurement. A caveat gets a pointer to its evidence, not an extra "may potentially".
4. **Keep it short and flat.** One paragraph per limitation, usually three to five, present tense, "we". No apology tone, no new results. A number repeated from the experiments is identical to its table and carries `% source: tab:...`.
5. **Place it as its own `\section{Limitations}`** where the template wants it, so the submission checklist can find it. Some venues require the section and do not count it in the page limit; the venue facts are in the submission checklist.

## Do not

- Invent a limitation, or copy a generic one. A limitation with no evidence pointer and no "not tested" label is filler.
- Contradict the abstract or the introduction. If the section undercuts a headline claim, that claim needs a narrower scope.
- Hide a loss that a results table shows (Decision Transformer left its Qbert loss to the table; the harness flags undiscussed losses).
- Report a measurement that is not already in the experiments, or a rounded variant of one.
- Let "future work" stand as the whole content. Next steps belong to the conclusion, tied to a named limit.

## Good / bad

Bad: "Our method has limitations and may not work well in all settings. We leave this to future work."

Good: "With fewer than 1k training examples the gain over the baseline is within the seed spread (\cref{tab:small}). We attribute this to the added module overfitting and have not tested it. The claims in the abstract are scoped to the larger-data regime."

## Checklist

- [ ] Every limitation has a `\cref` to its evidence or the words "not tested".
- [ ] Each loss or tie in the results tables is discussed there or listed here.
- [ ] `verify --paper --json` was read, and each accepted finding appears here or in the results.
- [ ] The abstract and introduction use the same scope as this section (no unbounded "always", "any", "all").
- [ ] Every repeated number matches its table cell and names its source.
- [ ] `node H/cli.mjs writing check --file <tex> --section conclusion` shows no new error (the harness reads limitation sections under the `conclusion` value; there is no `--section` value of their own).

## Recovery

- No losses in the experiments: ask the person what they saw, then look at what was never tested (datasets, scales, seeds, compute) and write those as untested scope, not as failures.
- `verify` returns `blocked`: report the finding IDs to the person. Accepting or dismissing a finding is theirs.
- A limit undermines a headline claim: tell the person, propose the narrower claim for the abstract and introduction, and do not soften it silently here.
