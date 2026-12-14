---
summary: What reviewers are asked to judge and how strong reviews read, so a reply targets the real criteria.
when: You read a review to decide what it really asks, which concerns matter, or whether a reply should accept or push back.
triggers:
  prompt:
    - reviewer guidelines
    - what do reviewers look for
    - how are papers scored
    - review criteria
    - reviewer instructions
    - soundness presentation contribution
    - is this concern fair
    - accept or push back
    - reviewer rating
    - meta-reviewer
    - area chair
    - reviewer's complaint
    - or can we ignore
  ko:
    - 리뷰 기준
    - 리뷰어 지침
    - 리뷰 점수
    - 지적이 타당한지
    - 반박할지 수용할지
    - 메타리뷰어
    - 점수를 매기는
    - 어떤 기준
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing reviewer-guidelines @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors); rewritten for Aster. -->

# Reviewer guidelines

## Why

A reply that argues against the wrong criterion wastes the limited space. Reviewers at major ML venues score four things, are told to judge the paper as written, and are told not to punish honest limits. Knowing this lets the reply answer what moves the score and concede what is fair. Venue rules change each cycle: verify any venue-specific fact against the current call for reviewers.

## Do

**Read each point against four dimensions.**

- Quality (technical soundness): are claims supported, proofs correct, baselines fair, methodology controlled?
- Clarity: is the paper organized, notation consistent, terms defined, detail enough to reproduce?
- Significance: will others build on it, does it address an important problem?
- Originality: new insight, not necessarily a new method; evaluation that explains why methods work counts.

Tag each point with the dimension it hits. A `soundness` point usually decides the score; a `typo` does not.

**Know what reviewers are told** (typical; verify against the current call): judge the paper as written, not as it could be; give a few actionable points; do not penalize honest limitations; assess reproducibility and ethics; do not demand unreasonable extra experiments or reject for missing citations to their own work. Score scales and rating labels are venue-specific: check the current call and read the rating field in `rebuttal.json` before reasoning about thresholds.

**Read the review the way strong reviews are written.** Good reviews re-express the paper fairly, list agreements, say what the reviewer learned, and only then criticize. So a reviewer's agreements are commitments you can build on, and their weaknesses are the part that decides.

**Expect these concerns and answer them with evidence from the paper.**

| Concern                           | What answers it                                                                   |
| --------------------------------- | --------------------------------------------------------------------------------- |
| Baselines too weak or missing     | Name the baseline, the setting, the number; or concede and promise the comparison |
| Missing ablations                 | Point to the ablation table, or propose the Experiment                            |
| No error bars or seeds            | State the number of runs and the spread; run more if absent                       |
| Incremental, "similar to X"       | Name X and the exact delta                                                        |
| Hard to follow, notation          | Point to where it is defined; promise a notation fix                              |
| Narrow evaluation, limited impact | State the scope; add a benchmark only if it exists                                |
| Claims not supported              | Quote the sentence and the table that supports it, or narrow the claim            |

**Accept fair criticism briefly.** Valid errors, missing related work, unclear explanations and missing details: "The reviewer is right that ... We will ...". Record the change with `paper propose`.

**Push back when it is warranted.** The reviewer misread the paper, the experiment is out of scope, or the claim is factually wrong. Point to the exact passage, number or equation, stay neutral, and do not argue taste.

## Do not

- Treat a score threshold as known; it differs per venue and year.
- Defend against a criticism the reviewer did not make.
- Answer a typo point with more words than the fix needs.
- Argue about subjective assessments or ask the reviewer to raise a score.
- Concede a point before checking the paper for the answer.

## Checklist

- [ ] Each point is tagged with the dimension it hits and answered on that dimension.
- [ ] Fair criticisms are accepted in one sentence with the change recorded.
- [ ] Every pushback cites a passage, a number or a result the person confirmed.
- [ ] Venue-specific claims (limits, scales, rules) were checked against the current call or labeled unverified.

## Recovery

- You cannot tell whether a concern is fair: read the cited section of the manuscript before answering, and if still unclear mark the point needs-the-person in the chat.
- The venue's review form is unknown: ask the person for the call or the review form rather than guessing the criteria.
