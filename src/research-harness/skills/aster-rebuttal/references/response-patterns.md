---
summary: 'Reply patterns by reviewer stance and point type: response modes, reply shape, character budget, concede or push back.'
when: Choosing how to answer a cluster, shaping a reply, or splitting the character budget across reviewers.
triggers:
  kinds:
    - experiment-request
    - clarity
    - related-work
    - novelty
    - soundness
    - reproducibility
    - presentation
    - typo
  prompt:
    - how to respond
    - response strategy
    - rebuttal strategy
    - reply pattern
    - nearest work
    - character budget
    - answer first then evidence
    - friendly reviewer
    - negative reviewer
    - novelty dispute
    - weak baseline
    - how should we answer
    - how should i answer
    - characters between
    - split the characters
    - should i concede
  ko:
    - 답변 전략
    - 반박 전략
    - 우호적인 리뷰어
    - 부정적인 리뷰어
    - 참신성 지적
    - 수용할지
    - 어떻게 답
    - 전략을 알려
---

<!-- Adapted for Aster from wanshuiyin/Auto-claude-code-research-in-sleep skills/skills-codex/rebuttal (response modes, strategy) @676f77f0 (MIT, (c) 2026 wanshuiyin) and obra/superpowers skills/receiving-code-review @522986d (MIT, (c) 2025 Jesse Vincent); rewritten for Aster. -->

# Response patterns

## Why

Replies fail in two ways: they argue where they should show a number, or they agree where the paper already holds the answer. A fixed mode per kind of concern keeps each answer short, grounded and honest, and a stance-aware budget keeps friendly reviewers from being ignored while the hard ones get the space.

## Do

**Shape every cluster reply the same way.** Sentence one is the direct answer. The next one to three give grounded evidence (a number from a Run or the paper, a table pointer, the exact passage). The last states what the paper will say or change (record it with `promises add` and `paper propose`).

**Pick the mode from the point `type`.**

| Point type                       | Mode                 | How                                                                                                        |
| -------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------- |
| clarity, presentation            | Direct clarification | Say where it is already stated, restate in one sentence, promise the rewording                             |
| experiment-request               | Grounded evidence    | Give the existing number if one exists; else `[TBD: ...]` and propose the Experiment; never imply a result |
| novelty                          | Nearest-work delta   | Name the closest prior work and the exact difference; credit it; do not argue importance                   |
| soundness                        | Assumption hierarchy | Separate the core assumption from the technical ones; say which result needs which                         |
| related-work                     | Narrow concession    | Concede the missing citation, say how the paper relates, promise the addition                              |
| reproducibility                  | Grounded evidence    | State what is released or reported (seeds, configs, compute); promise missing detail                       |
| typo                             | One line             | "Fixed in the revision" with the change recorded                                                           |
| a claim the paper cannot support | Future-work boundary | State the limit plainly, say what would be needed, do not promise it                                       |

**Verify before you concede.** Check each reviewer claim against the paper first. Do not open with performative agreement ("Great point!"). Concede in one clear sentence when the reviewer is right; push back with the passage, the number or the Run when not.

**Match the stance.** Read `rating` and `confidence` in `rebuttal.json`.

- Positive: answer them fully and reinforce the supportive framing; their concerns still count.
- Swing: lead with the strongest evidence for their specific doubt, since this reply can move the decision.
- Negative: answer the substance once, concede narrowly what is true, and do not spend space on an unwinnable argument.
- Unknown: treat each point on its merits.

**Budget the characters.** About 10-15% for the opener, 75-80% for the per-reviewer answers, 5-10% for the closing. The opener carries the two to four global resolutions that several reviewers share; per-reviewer answers can point to it.

**Heuristics from successful rebuttals.** Evidence over assertion; a concrete number for any counter-intuitive point; for a theory concern, separate the core assumption from the technical ones; answer every reviewer, friendly ones too.

## Do not

- Invent an experiment, number, derivation, citation or link; if no strong evidence exists, say less.
- Promise what the person has not approved.
- Argue after a clear concession is due, or repeat an argument the reviewer already rejected without new evidence.
- Use a thank-you paragraph in place of an answer.
- Drop a reviewer's hard point to fit the limit; shorten the wording instead.

## Checklist

- [ ] Each cluster reply starts with a direct answer, then evidence, then the paper implication.
- [ ] Each mode matches the point type; no result implied where it reads `[TBD: ...]`.
- [ ] Every concession was checked against the paper first.
- [ ] Opener, per-reviewer and closing text fit the budget split and the limit in `rebuttal.json`.
- [ ] Friendly reviewers got real answers.

## Recovery

- You cannot ground a reply: write less, say `[TBD: ...]`, and tell the person which Experiment or number would settle it.
- A reply drifted into argument: cut it to answer, evidence, implication.
- Two reviewers asked the same thing in different words: group them in one cluster and let `assemble` cross-reference the answer.
