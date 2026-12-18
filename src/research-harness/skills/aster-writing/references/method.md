---
summary: Turn code or a skeleton into a method section ordered by idea, with reasons, notation and no results.
when: Drafting or revising the method or approach section, especially from code, or fixing code leaks and undefined symbols.
triggers:
  commands:
    - writing\s+(?:check|outline|skeleton\s+\w+)\b.*--section\s+method\b
    - writing\s+context\s+--code\b
  paths:
    - '**/sections/*method*.tex'
    - '**/sections/*approach*.tex'
    - '**/method.tex'
  kinds:
    - method
    - methods
    - approach
  prompt:
    - method section
    - methods section
    - approach section
    - from the code
    - code to method
    - turn the code into
    - describe the algorithm
    - notation
    - undefined symbol
    - design choice
    - sections/method.tex
    - writing context
  ko:
    - 방법 섹션
    - 방법론
    - 방법 서술
    - 코드로 방법
    - 표기법
    - 기호 정의
---

# Method

## Why

In the writing bench, 15 of 24 naive drafts ordered the method like the code, every one missed the derivation or analysis the paper was about, 12 had steps without a reason, undefined notation or no alternative, and Claude credited the person's method to a published paper in 3 of 6 drafts. Harnessed drafts sometimes reported ablation results here, which judges flagged as out of scope.

## Do

From code to method:

1. Run `node H/cli.mjs writing context --code <folders>` and read the code. Write the code manifest in the chat: code symbol, what it does, class (core idea, design choice, invariant that makes a claim true, analysis, engineering, config), destination (main text, appendix, omit) and its paper name. Expect about 30% in the appendix or nowhere. Note the commit you read; if code and paper diverge (flags, versions), say which one the text describes.
2. Ask once, in one message, for what code cannot show (skip what you know): why the naive version or obvious baseline fails and what shows it; which alternatives were tried or ruled out; which detail looks minor but is essential; whether the method derives from an objective (the baseline objective and the key step); which numeric values are design decisions and which ablation supports them; **which parts are the person's and which are borrowed, from where**; which code paths are the method and which are options or dead branches.
3. Plan the method skeleton (GAP, WHY-NOT, INSIGHT, APPROACH, EVIDENCE, and ORDER: the subsections by idea) and draft from it. Stop for the person's yes only when they asked to check first.
4. Draft each subsection: intuition (what it does and why it is needed), formalism with a `where` clause and a behavioural reading, design choices with reasons and counterfactuals, then a short implementation paragraph with only what a claim depends on. Before leaving a question open, look for its answer in the manuscript; if an experiment tests the choice, give the reason and point to it (`\cref{sec:ablation}`) without its numbers. Only what no source answers becomes a `\todo{}`. Plan one overview figure or algorithm box when there are more than three steps.
5. Run `node H/cli.mjs writing check --file <tex> --section method`, fix, then score the self-critique rubric.

Structure and prose:

- Order by idea: intuition before formalism (15 of 18 published methods). Open with the problem setup in the baseline's notation, then what changes; or the terms of the objective; or a derivation chain (obstacle, then the trick that removes it); or named design decisions. Analysis first is fine when the design follows from a finding. Formalism first only when the derivation is the insight, with a plain reading after each key equation.
- Give every design choice a purpose clause, the choice, a counterfactual ("Using X instead would ... because ...") and a pointer to the ablation. Frame a knob by its two failure modes. Where two explanations are possible, say which experiment distinguishes them.
- Main text: the operation that carries the idea, the one value that matters, invariants that make a claim true. Appendix: architecture details, schedules, hyperparameters. Omit: flags and modes, padding, dtype, devices, distributed code, logging, chunking, clamps, version branches, library call names. Commit to one code path; a studied variant is an ablation.
- Describe the mathematical operation, not the kernel trick ("reshape and project", not "strided convolution"). Promote what the code computes but never names (a normalisation line becomes a named step).
- Define each symbol in the sentence that introduces it (`Let ... denote`, a `where` clause after a display equation). One symbol, one meaning; map code names to paper symbols and never reuse identifiers. Define only what is used. Write the baseline in the same notation. The harness flags a symbol used before definition (WN-UNDEFINED).
- Keep results out: the method says what and why, and points forward. The harness flags measured outcomes here (WS-METHOD-RESULT).
- Size: paragraphs about 90 words (73-108), the whole method about 770-2,500 words. Present tense and "we" (published methods use "we" about 27 times per 1,000 words; naive Codex methods 1.2).

## Do not

- Credit the method or a part of it to a published paper because you recognise the code ("follows X et al."). Credit prior work only where the person says a part is borrowed, and then say what was taken.
- Write identifiers, flags, file names or `\texttt` names in prose (WK-CODE, WK-TEXTTT), engineering detail (WK-DETAIL), options as method (WK-OPTIONS) or code narration such as "the function loops over" (WK-NARRATION).
- Write passive, impersonal code documentation (WP-PASSIVE, WP-WE).
- Present the code order as the paper's order.

## Checklist

- [ ] The manifest exists and about 30% of the code is in the appendix or omitted.
- [ ] Subsections follow the idea; each key equation is followed by its reading.
- [ ] Each main design choice has a reason and a counterfactual.
- [ ] No result numbers; `writing check --section method` shows no WS-METHOD-RESULT, WK-* or WN-UNDEFINED.
- [ ] The commit read and what the person said is borrowed appear in the hand-off.

## Recovery

- The person cannot answer the question list: leave those steps as `\todo{evidence: ...}` and list them in the hand-off; never invent a reason.
- The code contradicts the paper: report both, and do not pick one silently.
- Symbols collide with the baseline's: rename ours and say so in the hand-off.
