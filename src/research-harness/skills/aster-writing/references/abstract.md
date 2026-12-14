---
summary: Write or revise the abstract last, from the confirmed skeleton and the body, at published length with sourced numbers.
when: Drafting, shortening or checking an abstract, or when its claims and numbers must match the body.
triggers:
  commands: ['writing\s+(?:check|outline|skeleton\s+\w+)\b.*--section\s+abstract\b']
  paths: ['**/abstract.tex', '**/sections/*abstract*.tex']
  kinds: [abstract]
  prompt:
    [
      abstract,
      abstract is too long,
      shorten the abstract,
      rewrite the abstract,
      150 words,
      tl;dr of the paper,
      word limit,
      summary paragraph at the top
    ]
  ko: [초록, 어브스트랙트, 요약문, 초록 다시 써, 초록 줄여]
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing phase5-paper-drafting (Step 5.1) @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors); rewritten for Aster. The rest is Aster's own writing bench. -->

# Abstract

## Why

In the writing bench, naive abstracts ran 1.4 times the published length. Abstracts written with the guide lost every abstract comparison: the agent withheld headline numbers or left a `\todo` although the body's tables held them. Judges also flagged abstract claims the body does not show.

## Do

1. Write it last, from the confirmed skeleton and the finished body. One paragraph of 5-9 sentences (published range 4-11), about 170 words (150-230; published median 175-183), one role per sentence. A lower venue limit wins.
2. Pick the order the paper's gap calls for and say which in the hand-off:
   - Gap-first: context, problem, prior limits, insight, approach, result, comparison. The default.
   - Approach-first: approach, insight or mechanism, result, comparison. For papers whose method name carries the gap.
   - Result-first: result, insight, comparison. For "nobody has shown X works".
3. Put the insight before the method's name, in plain words.
4. Cover every contribution the introduction lists with a clause or a sentence (a second application, a generalisation result, a variant, an analysis) before spending words on mechanism. The method gets its one insight: no estimator names, loss terms, hyperparameters or critique of a baseline's derivation.
5. Carry one to three headline numbers, each with its condition, taken from claims or the body's tables, with the source in a comment (`% source: tab:main`). If the claim is "better", give a scoped number; if it is "simpler" or "equivalent", relative wording is enough (5 of 18 published abstracts have none).
6. State each claim at the strength the body shows: no stronger ("avoids both problems"), no vaguer ("also changes samples" for a measured gain). Add no expectation or mechanism the body does not test. Every abstract claim must appear in the body.
7. As a final check, the five-sentence formula should be readable inside it: what was achieved, why it is hard and important, how (with the keywords a searcher uses), what evidence, the most remarkable number.
8. Delete generic openings such as "Large language models have achieved remarkable success".
9. Run `node H/cli.mjs writing check --file <tex> --section abstract`, fix, then score the self-critique rubric.

## Do not

- Leave a `\todo` in an abstract. When the body has no number for a finding, state the finding concretely without one ("outperforms reward-weighted regression on all three rewards") and list the missing number in the hand-off.
- Use `\ref`, `\cref` or `\cite`. The harness flags a citation (WC-ABSTRACT-CITE) and a pointer to a figure, table or section (WF-ABSTRACT-REF); name the idea, and name the source in a comment.
- Use undefined acronyms or symbols, or phrases such as "paves the way".
- Use unscoped superlatives or unbounded words ("always", "guarantees"); the harness flags them (WC-SUPERLATIVE, WH-UNIVERSAL).
- Stack more than three numbers, or copy a sentence from the introduction.

## Good / bad

- Bad: "Our method significantly outperforms all baselines on all benchmarks."
- Good: "On 15 tasks from 4 benchmarks, the method improves the average score by 46.9% over the strongest of three baselines." with `% source: tab:main` beside it.

## Checklist

- [ ] 150-230 words, one paragraph, no list or markdown; `WS-LENGTH` is clear.
- [ ] Every contribution in the introduction has a clause here, and every abstract claim has a body paragraph.
- [ ] Each number matches the body or claim exactly (value, rounding, condition) and has a `% source:` comment.
- [ ] No `\todo`, `\cite`, `\ref`, undefined acronym or unscoped superlative.
- [ ] The insight comes before the method's name; the coined term is the one used elsewhere.

## Recovery

- Over length: delete restating and announcing sentences first, then secondary mechanism, then merge sentences that share a role.
- No source for a number: search the manuscript's tables and `data/`, then `node H/cli.mjs claim list`. If none holds it, drop the number and report it.
- Abstract and body disagree: change the abstract, not the body, unless the person asks otherwise.
