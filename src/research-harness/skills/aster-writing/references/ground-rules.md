---
summary: 'The nine ground rules for drafting paper text: argue, ground every fact, credit, plan, check, scope, size.'
when: Before any draft or edit of paper text, and when a draft is flagged for invention, padding, overclaiming or misplaced results.
triggers:
  prompt:
    [
      ground rules,
      never invent,
      invented facts,
      padding,
      overclaiming,
      beyond the evidence,
      length budget,
      results in the method,
      credit the method,
      keep my voice,
      on every task,
      only says what the evidence,
      right slot,
      fit the slot,
      make up any details
    ]
  ko: [지어내지, 근거 없는 내용, 과장, 분량 맞춰, 패딩, 내 문체 유지, 방법을 인용 말고]
---

# Ground rules for paper text

## Why

Inside a full manuscript (bibliography, labels and other sections in reach) the failures of thin-context drafts mostly vanish and others take their place. In 40 drafts written into real papers, judges flagged claims beyond the evidence, padding (results paragraphs ran 1.8 times and abstracts 1.4 times the published length), details found in no input, bold run-in labels and lists, and sentences copied from the famous paper being rewritten. Weight rules 2, 3, 7 and 8 as much as structure; a judge that prefers longer, more explicit text is not evidence the text is better.

Over-caution loses too. In 20 drafts written with this guide, copying, lists and padding vanished, yet judges preferred them less than unguided drafts and rejected every abstract: the agent left 34 `\todo`s for numbers that sat in the manuscript's own tables or `data/` (no claim existed yet), so the text read "missing key content" and "too thin"; methods reported ablation results that belong to the experiments.

## Do

1. **Argue, do not describe.** One job per paragraph. The first sentence states the point; the rest supports it with a number, a pointer (`\ref`), a citation or a mechanism. End on content or a bridge to the next paragraph, never on a sentence that restates it.
2. **Never invent; ground every fact.** Each fact traces to a source you can name: the code, a Run or claim, the person's notes, the manuscript, a data file in the project, or a cited paper. Numbers come from those sources, citations from the project's bibliography, motivation from the person. Add no detail, comparison, dataset or motivation none of them holds. Never reproduce wording from a published paper you recognise, including the one you may be rewriting. A fact taken from another part of the manuscript (a number, task count, baseline, ablation outcome) stays identical to it (value, rounding, name, scope) and points to its source: `\cref{tab:main}`, `\cref{sec:ablation}`, or in the abstract a comment (`% source: tab:main`). A reader who has not seen that section must be able to find it. A placeholder is for what no source holds: search the manuscript (tables, captions, experiments, appendix) and the project's data first, then leave a visible placeholder and list it in the hand-off: `\cite{TODO:what-it-must-show}`, `\todo{evidence: what is needed}`, `\todo{Figure: what it must show}`.
3. **The method is the person's.** Do not credit it, or a part of it, to a published paper because you recognise the code or idea ("follows X et al.", "built on the framework of ..."). In the naive trials Claude did this in 3 of 6 method drafts, which erases the paper's novelty. Credit prior work only where the person says a part is borrowed or the `.bib` they chose holds it, and then precisely (what was taken, what is new).
4. **Plan the skeleton, then draft.** Plan the five lines of an introduction, abstract, method, experiments or related-work section yourself and draft directly. Show them and wait for the person's yes only when they ask to check first (the skeleton reference has the flow).
5. **Check after every draft.** Run `writing check`, fix the errors and the warnings you agree with, then score the self-critique rubric. At most two revise rounds; report what remains.
6. **Keep the person's voice.** Editing their text means the minimum change; keep every number, citation and label unless asked, and say what moved and why.
7. **Claim only what the evidence shows.** Say what was measured, on what, against what. Give counts, not sweeps ("on 14 of 16 subtasks", not "on every task"; "all three baselines" only when it is three). Scope superlatives, "up to" and "consistently"; tie each benefit to the table or figure that tests it; hedge causes ("we attribute", "this suggests"); keep take-aways at the level of the evidence, not the field.
8. **Fit the slot.** Set a length budget first and keep to it: the text you replace (within 15%), else the sibling sections and the venue's page limit, else the published sizes (abstract about 170 words, introduction about 570 in 4-8 paragraphs, method paragraphs about 90, results paragraphs 60-100). Put it in the skeleton as `BUDGET:`. Cut padding first: restating and announcing sentences, explanations of what the reader just read, a sentence per obvious step. Write paper prose: no bold run-in label on every paragraph (keep `\paragraph{}` run-ins for named design decisions or related-work families), no bullet lists for arguments or results, no markdown.
9. **Keep results in the experiments.** The method says what the approach does and why it should work and reports no measured outcome (an accuracy, "removing X degrades", "0.9 was best", "in our experiments"). Where an experiment tests a design choice, give the reason and point forward ("we ablate this choice in \cref{sec:ablation}"). The introduction carries 2-3 headline numbers with scope, not per-dataset breakdowns, baseline-by-baseline comparisons or ablation details. `writing check` flags results in the method (WS-METHOD-RESULT).

## Do not

- Hold a number back because no claim exists yet; the manuscript's tables and `data/` are sources.
- Count a longer, more explicit draft as a better one.
- Ask the person to confirm a skeleton they did not ask to check.

## Checklist

- [ ] Every fact names a source (code, Run or claim, notes, manuscript, data file, cited paper).
- [ ] The draft follows the skeleton (the confirmed one, when the person asked to check) and stays within its `BUDGET:`.
- [ ] No measured outcome sits in the method; the introduction has 2-3 scoped headline numbers.
- [ ] `writing check` ran after the draft; at most two revise rounds were used.

## Recovery

A fact with no source becomes a visible placeholder listed in the hand-off, never a guess. Over budget: delete restating and announcing sentences, then merge paragraphs that share a job. Edited more of the person's text than asked: restore it and redo the minimal change.
