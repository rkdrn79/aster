---
summary: The 16-item self-critique rubric scored after writing check, the short hand-off, and the notes that carry it forward.
when: After a draft and its writing check, before reporting; and when handing off open placeholders to the next session.
triggers:
  commands:
    - state\s+note\b
  prompt:
    - self-critique
    - self critique
    - score the draft
    - rubric
    - hand-off
    - handoff note
    - open placeholders
    - what remains
    - report back
    - what is still open
    - handed off
    - state note --section
  ko:
    - 자기 비평
    - 루브릭 점수
    - 인수인계
    - 남은 작업 정리
---

# Self-critique and hand-off

## Why

`writing check` finds mechanical problems; it cannot tell whether the argument holds. Scoring each rubric item with a verbatim quote makes the agent look at its own text, and a hand-off that lists placeholders keeps the person from finding invented content later.

## Do

After `writing check`, score each item 0 (fails), 1 (partly) or 2 (passes) with a verbatim quote as evidence. Fix every 0, revise at most twice, and report the remaining 1s.

| #   | Question                                                                                                          |
| --- | ----------------------------------------------------------------------------------------------------------------- |
| 1   | Is there one sentence that states the gap, and does it carry evidence?                                            |
| 2   | Is each criticised prior approach credited, then criticised by mechanism, with a citation?                        |
| 3   | Is the insight one sentence, before the method's name, and does it explain the gap?                               |
| 4   | Does every claim have a number, a reference or a citation nearby, and does every number name its source?          |
| 5   | Are superlatives and aggregates scoped, and unbounded words justified?                                            |
| 6   | Does every paragraph have one job, stated in its first sentence, and end on content?                              |
| 7   | Method: ordered by idea; every step has a reason; main choices have a counterfactual; no measured results?        |
| 8   | Method: no code identifiers, flags or defaults in prose; engineering detail in the appendix?                      |
| 9   | Is every symbol defined at first use, with one meaning?                                                           |
| 10  | Are mechanisms hedged and measurements stated flatly?                                                             |
| 11  | Is every introduction claim paid off in the experiments, and every float interpreted?                             |
| 12  | Did I invent anything? Can I name each fact's source; is a fact from another section identical, pointed to?       |
| 13  | Is the method credited to the person, and only borrowed parts to their sources?                                   |
| 14  | Is the coined term used identically everywhere?                                                                   |
| 15  | Quote the three most generic sentences (they could be in any paper) and rewrite them with this paper's specifics. |
| 16  | Is the text within its length budget, with no run-in label on every paragraph, no list and no markdown?           |

**Hand-off**, briefly:

- the skeleton and variant used, and the length against its budget;
- the facts you added beyond the person's text, each with its source;
- numbers taken from the manuscript or data without a claim, as claims to record;
- open placeholders (citations, evidence, figures) as a checklist;
- `writing check` counts before and after, and the rubric's top remaining issues;
- anything in the code that contradicts the paper.

**Carry it forward.** The chat is not the only reader: a fresh session starts from the state brief. After the hand-off, record what remains:

```bash
node H/cli.mjs state note --section open-questions --text "Figure 1 missing; \cite{TODO:attention sink} in intro para 2"
node H/cli.mjs state note --section next-step --text "Run claim scan, then draft the experiments section"
node H/cli.mjs state note --section assumptions --text "UNVERIFIED: 22.2x speedup is vs recomputation - basis: tab:main; check: claim list"
```

`state note --section` takes `goal`, `assumptions`, `dead-ends`, `open-questions` or `next-step`. Each call replaces that whole section (up to 4,000 characters), so write the full list every time; `--clear` empties it. Write each assumption as one line in the form `UNVERIFIED: <claim> - <basis>; check: <command>`. Before you report numbers from the manuscript, run `node H/cli.mjs verify --paper` and read its `verdict`.

## Do not

- Score an item 2 without a quote that shows it.
- Revise a third time; report what remains instead.
- Report a rubric score as the paper's quality: it measures this draft against this checklist.

## Checklist

- [ ] All 16 items have a score and a quote, and every 0 was fixed.
- [ ] The hand-off lists placeholders, added facts with sources, and the `writing check` counts before and after.
- [ ] Open placeholders and the next step are saved with `state note`.
- [ ] `verify --paper` ran before any manuscript number was reported.

## Recovery

Still 0 on an item after two revise rounds: leave it, quote it in the hand-off, and say what evidence or decision the person must supply. `state note` refuses an unknown section: use one of the five names above. A note is stale after the person resolves a placeholder: rewrite the section with `state note --text`, or `--clear` it.
