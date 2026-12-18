---
summary: Draft or revise the introduction paragraph by paragraph from its skeleton, with gap, insight and contributions.
when: Writing or revising the introduction, its gap paragraph, teaser figure plan or contributions list.
triggers:
  commands:
    - writing\s+(?:check|outline|skeleton\s+\w+)\b.*--section\s+intro\b
  paths:
    - '**/sections/*intro*.tex'
    - '**/*introduction*.tex'
    - '**/intro.tex'
  kinds:
    - intro
    - introduction
  prompt:
    - introduction
    - intro section
    - draft the intro
    - gap paragraph
    - contributions list
    - contribution bullets
    - intro teaser
    - opening paragraph
    - motivation paragraph
    - why anyone should care
    - first page of the paper
    - --section intro
  ko:
    - 인트로
    - 서론
    - 소개 섹션
    - 기여 목록
    - 서론 다시 써
    - 동기 문단
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing phase5-paper-drafting (Steps 5.2 and 5.3) @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors); rewritten for Aster. The rest is Aster's own writing bench. -->

# Introduction

## Why

In the writing bench, naive introductions described instead of arguing: most carried no citation, no figure reference and no hedge, buried the insight, and ended on a contributions list that repeated the paragraphs above (Claude did this in 5 of 6 drafts; no published paper does). Published introductions cite about 1.8 times per 100 words and hedge 1-7 times per 1,000.

## Do

1. Read the five-line skeleton first (`node H/cli.mjs writing skeleton get --section intro`); a confirmed one is the plan. With none, plan the lines yourself from the notes and the paper. Draft from the paragraph plan, not from the code or notes.
2. Set the budget: about 570 words (published 370-830) in 4-8 paragraphs of about 86 words, one to 1.5 pages. Put it in the skeleton as `BUDGET`. Name the VARIANT in the hand-off: classic gap; diagnostic question; observation-led; reframing; method-forward (a method-forward intro is fine when related work carries the critique).
3. Write the moves in order, one job per paragraph, the first sentence stating the point:
   - context with specific, cited facts (no "In recent years");
   - the gap with its evidence, plus the teaser figure that shows it. Show the gap with a number, a figure, a construction or a cited failure; never assert it;
   - why the obvious fixes fail. Concede what they solve, then name the mechanism that still fails, with a measurement when one exists, and a citation for every criticised family. Adjectives such as "suboptimal" are not criticism;
   - the insight in one sentence, before the method's name. The method follows from it ("Based on this analysis, we introduce ...");
   - the approach as its consequence. Each claimed advantage names the prior mechanism it removes and where that mechanism was shown to hurt;
   - 2-3 headline numbers with scope, from claims or the manuscript's tables, pointed to (`\cref{tab:main}`);
   - where it loses, if the skeleton has `LOSES`: a losing regime stated with its cause reads as confidence.
4. Name each baseline you will compare against. Take from other sections only the facts this argument needs, identical to them and pointed to; leave breakdowns there. If it is not obvious why the approach answers the gap, add one intuition example.
5. Plan the teaser figure together with the gap paragraph. Reference it in the text; if it does not exist, write `\todo{Figure: what it must show}` (`WF-NO-REFS` flags an introduction with no figure or table reference).
6. Check that every challenge raised is answered later in the paper; cut any you cannot answer.
7. Contributions: 2-4 verifiable items, each naming an artefact or finding and where it is shown (a section, table or number), or no list at all. A result ("22.2x faster") is evidence for a contribution, not a contribution. A section map is not one either. For empirical papers, write the findings first and reuse them as bullets and headings.
8. Run `node H/cli.mjs writing check --file <tex> --section intro`, fix, then score the self-critique rubric.

## Do not

- Restate paragraphs in a closing list (`WP-CONTRIB-RECAP` flags a contribution that repeats 60% of an earlier paragraph).
- Carry per-dataset breakdowns, baseline-by-baseline comparisons or ablation details; the experiments hold them.
- Open paragraphs with continuation words ("Also", "In addition", "This"), or open the paper with a template phrase.
- Write unscoped sweeps ("on every task"); count instead ("on 14 of 16 tasks").
- Invent a motivation, dataset or comparison none of the inputs contains; leave `\cite{TODO:what-it-must-show}`.

## Good / bad

- Bad gap: "Existing methods struggle with long contexts."
- Good gap: "Perplexity explodes once the cache exceeds the training length (Fig. 1)." Then the fix that almost works and why it still fails.

## Checklist

- [ ] The gap paragraph holds a number, `\ref`, `\cite` or a construction.
- [ ] The insight sentence comes before the method's name and explains the gap.
- [ ] Every criticised prior family has a citation from `writing bib`; no invented key.
- [ ] 2-3 headline numbers each have a scope and a source (claim or `% source:` comment).
- [ ] Length is within the budget; no bold run-in labels, bullet arguments or markdown.
- [ ] Each introduction claim is paid off in the experiments.

## Recovery

- The person asked to check the outline first and it is still a draft: show it, stop, and wait for their yes (the skeleton reference has the flow). Otherwise draft without asking, and keep MISSING evidence as placeholders.
- Over budget: delete restating and announcing sentences first, then merge paragraphs that share a job.
- No gap evidence exists: write the gap as a visible placeholder and list the evidence needed in the hand-off.
