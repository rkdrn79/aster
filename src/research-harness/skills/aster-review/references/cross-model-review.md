---
summary: 'Review a plan, draft or result set with another provider: blind findings, attack, defend, distill, kill-argument.'
when: The person wants another model to review or red-team a plan, draft or result set before a spend, submission or rebuttal.
triggers:
  commands: ['research model resolve', 'agent list']
  prompt:
    [
      have codex review,
      review with another model,
      red team this plan,
      simulate three reviewers,
      kill argument,
      adversarial review,
      second opinion on the draft,
      reviewer 2 simulation,
      red-team,
      skeptical reviewer,
      strongest rejection,
      rejection paragraph,
      second reader
    ]
  ko: [다른 모델로 리뷰, 레드팀, 반박 리뷰, 리뷰어 시뮬레이션, 초안 검토시켜줘]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-adversarial-consensus and its consensus-protocol doc @2ab733f (MIT, (c) 2026 oh-my-hermes contributors); NousResearch/hermes-agent research-paper-writing (reviewer-guidelines doc) @5feb54a (MIT, (c) 2025 Nous Research); wanshuiyin/Auto-claude-code-research-in-sleep skills/kill-argument @676f77f0 (MIT, (c) 2026 wanshuiyin); EricssonResearch/academic-writing-review (experimental-rigor) @1082254c (MIT, (c) 2026 Ericsson AB). Rewritten for Aster. -->

# Cross-model review

Independent readers, not a debate; the output is a short list of findings the person can act on. `node H/cli.mjs` is the research harness (`H` is the parent folder of the path that `aster research harness-path` prints).

## Why

Agents that read each other converge; that is not review. A reviewer from the author's provider shares its blind spots, an attack round that may be answered becomes a debate, and about one finding in ten does not survive checking against the code or data.

## Do

1. Choose a reviewer provider that differs from the author's (the agent that wrote the material). `aster research model resolve --category review-cross --provider <claude|codex|gemini> --json` names the model and effort; `--attempt <n>` moves down the chain when a provider refuses a model. Exit 1 means the chain is used up: tell the person and stop. If only the author's provider is available, label the result "same-provider review".
2. Ask through `aster-orchestration` and keep the reply in this chat. An existing agent chat (`aster agent list --json`) already knows the project, so it gives a second opinion, not a blind read; a supervised worker started fresh gives a blind read.
3. A fresh-context reviewer gets only the paper or plan and the result files, as paths, plus the question. No summary of results, no earlier reviews, no fix list, no explanation from the author.
4. Seat 3 to 5 reviewers, each with an angle no other seat covers: skeptic (what is assumed, not shown), validator (how anyone would know; what the failing case looks like), methodologist (units, seeds, baselines, splits), researcher (prior work, stronger baselines), plus a domain seat (cost, ethics) if needed. Two seats with one angle are one seat.
5. Round 1, blind findings: same problem and files, separate contexts; each finding cites `path:line` or says "assumption". One agent playing every seat in turn: mark the round "independence caveated".
6. Round 2, attack only: each seat attacks others' findings (unsupported, case not covered, cost not priced, conflict); nobody defends their own. An empty attack round means the roster is wrong: name the missing angle and add a seat instead of reporting consensus.
7. Round 3: each objection gets one verdict. Defend with evidence, refine (narrow the finding), or concede (strike it, do not soften it into a hedge). At most 4 rounds in all; list any dispute still open.
8. Distill by subtracting only. Every line traces to a surviving finding and sits in one of four buckets: Hard Constraints (no surviving objection disputes them), Decisions (settled, with the reason), Risks (refined, priced, not blocking), Open Questions (unsettled, with the evidence that would settle them; every unsupported objection lands here). No fifth bucket, no steps. The bundle is input to the person's decision, not a plan.
9. Kill-argument, before submission or a rebuttal and after ordinary review has settled: reviewer 1 (fresh) writes the single strongest rejection memo, about 200 words (at most 250), one argument, citing `path:line`, no hedging. Reviewer 2 (fresh, separate) receives the paper and the memo, splits it into 3 to 7 points, and marks each `answered`, `partly answered` or `unresolved` with `path:line` evidence, a severity (critical, major, minor) and, if unresolved, a one-sentence fix. A deliberate author choice is at best `partly answered`. Report the counts and top three actions.
10. Reviewer prompt: restate the claim fairly, list what is supported, then 3 to 5 weaknesses, each with evidence and what would change the reviewer's mind. Cover: are claims supported, are baselines fair and recent, are seeds and error bars reported, is hyperparameter tuning documented. Label each finding `defect` (wrong), `gap` (absent) or `risk` (claim outruns evidence).
11. Verify before you report. A different reader opens the `path:line` of each finding and marks it confirmed or dropped. A report is a defect list to check, not a grade.
12. Hand over: findings with checkable evidence go in with `node H/cli.mjs quality add ...` (see `aster-core`); the rest are Open Questions in the reply. Offer `analysis add --kind note` to keep the bundle. Do not score the paper or decide for the person.

## Don't

- Don't use the author's provider and call it independent.
- Don't show a seat another's findings in round 1, or let it defend itself in round 2.
- Don't turn the buckets into a plan, a fix list or a recommendation.
- Don't hand the reviewer your summary of results.
- Don't run it for a small local choice with no contested decision.

Failure modes:

- **Every seat agrees in round 1.** Is: seats were not independent, or an angle is duplicated. Fix: rerun seats separately; replace the duplicate.
- **Round 2 is polite.** Is: self-defence leaked in. Fix: restate the rule; rerun it.
- **Buckets full of "consider", "may".** Is: conceded findings were softened. Fix: strike them.

## Checklist

- [ ] Reviewer provider differs from the author's, or the report says same-provider
- [ ] Reviewers received paths only; round 1 was blind or marked caveated
- [ ] Round 2 attacked only; every objection has defend, refine or concede
- [ ] Four buckets, no fifth, no plan; at most 4 rounds
- [ ] Every reported finding was checked by a second reader against `path:line`

## Recovery

- `model resolve` exits 1: report that no reviewer is configured; ask the person to set a provider in Settings.
- The reviewer returns praise or a balanced list: ask again, attack only.
- A finding fails verification: drop it and say how many were dropped.
- Stop and ask the person when only the author's provider exists or the reviewer would need private data.
