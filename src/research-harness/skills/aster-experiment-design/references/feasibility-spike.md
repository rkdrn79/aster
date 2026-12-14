---
summary: 'Split an idea into 2 to 5 falsifiable pilots, run the likeliest killer first, ask the open questions in one message.'
when: An idea is untested and a full plan would be premature, or you are about to ask the person planning questions.
triggers:
  prompt:
    [
      is this idea feasible,
      cheap falsifier,
      pilot first,
      before the big run,
      validate the idea,
      feasibility spike,
      given when then,
      grill me on this idea,
      is it even possible,
      falsifiable pilot,
      pilot questions,
      which one to run first
    ]
  ko:
    [
      본 실험 전에 파일럿,
      아이디어 검증,
      실현 가능성,
      싸게 먼저 확인,
      먼저 물어봐줘,
      번호 붙여서,
      뭘 알아야,
      질문이 있으면
    ]
---

<!-- Adapted for Aster from NousResearch/hermes-agent skills/software-development/spike @5feb54a (MIT, (c) 2025 Nous Research), itself adapted from gsd-build/get-shit-done (MIT, (c) 2025 Lex Christopherson). The INCONCLUSIVE and timeout states are the idea of rlaope/oh-my-hermes omh-decision-prototype @2ab733f (MIT), written without its text. The grill section is Aster's own, from the idea in Hermes grill-me, which is not fetched (ideas from mattpocock/skills, MIT, (c) 2026 Matt Pocock). Rewritten for Aster; ML sections are Aster's own. -->

# Feasibility spike and the questions to ask first

Test whether an idea can work before planning a study around it, and ask the person only what changes the plan. `node H/cli.mjs` is the research harness; `H` is the parent folder of the path `aster research harness-path` prints.

## Why

A plan built on an untested idea spends its budget on the easy parts. The pilot that can kill the idea should run first, and a pilot that kills it is a success: it cost little and saved the main stage. Questions asked one at a time, or asked about facts the agent could look up, waste the person's turns.

## Do

1. Decompose the idea into 2 to 5 independent feasibility questions, each one pilot, as a table of Given, When, Then with a risk level. Example: Given a 10% labelled subset, when the method trains for 2 epochs, then validation accuracy is above the baseline by at least 1 seed std. A good question is specific with an observable number; a bad one is broad, has no number, or is "read the docs". Skip the split only when the person already named the one pilot they want.
2. Order by risk: the pilot most likely to kill the idea runs first. This is the plan's S1 cheap falsifier; the easy parts wait for it.
3. Show the table and ask whether to run all in this order. The person may drop, reorder or reframe before any GPU time is spent.
4. A pilot is a script plus a logged number, not an interactive demo and not a log line saying it works. Run it with `run exec --experiment <slug> --name pilot-<question> --metric-def <name>:<direction> -- <command>` so the number lands in the Run; keep pilot code throwaway and outside the main table (purpose `pilot`).
5. Budget each pilot in GPU-hours before it starts (`plan estimate`, or a timed Run from `plan costs`), and check capacity with `aster gpu status`; launching and waiting belong to `aster-runs`. A pilot that reaches its budget without an answer stops.
6. Depth over speed: one happy-path result is not a verdict. Compare the delta with the seed spread (3 seeds when it is near), test one edge case, and follow a surprising number before you write the verdict.
7. Write the verdict for each pilot with its number: `VALIDATED` (the core question is answered yes, with evidence), `PARTIAL` (it works under stated constraints), `INVALIDATED` (it does not work, for this reason; a successful pilot), `INCONCLUSIVE` (it could not answer: a crash, a timeout at the budget, a spread larger than the effect). `INCONCLUSIVE` is spent budget, not a pass: say what would answer it and what that costs. Save the verdict as an analysis note (`analysis add`) and use it as the S1 gate.
8. What to pilot next: when pilots exist, look for two validated ones that touch the same resource but were tested apart, an output assumed to fit the next stage's input, capabilities assumed but unproven, and a different angle on a `PARTIAL` or `INVALIDATED` pilot. Propose 2 to 4 as Given, When, Then and let the person choose.

## Ask first: the grill

Feeds step 0 of the workflow, at most five questions.

1. Do the facts yourself: read the manuscript and repo, run `papers search`, read `plan costs`. Facts are the agent's job; decisions are the person's.
2. Ask only what changes the plan: compute (GPU-hours or GPUs and days) and deadline, team size, venue, must-have baselines or datasets, the codebase, what would make them drop the idea.
3. Ask every question whose prerequisites are settled in one numbered message, each with your recommended answer, so the person can reply "yes to all but 3". Ask a dependent question after the answer it depends on.
4. If no answer can come (a one-turn session), continue with stated assumptions marked provisional, never an invented budget.

## Don't

- Do not call a pilot VALIDATED after one run on one seed.
- Do not build a demo the person must click to believe; log the number.
- Do not pilot what a paper or the code already answers; read it.
- Do not run easy pilots first for comfort.
- Do not ask a question you can answer from the repository.

## Checklist

- [ ] 2 to 5 questions, each Given, When, Then, with a number that would kill it.
- [ ] The riskiest pilot is first and has a GPU-hour budget.
- [ ] Each pilot has a verdict (`VALIDATED`, `PARTIAL`, `INVALIDATED` or `INCONCLUSIVE`) with its number, recorded.
- [ ] Open questions went out as one numbered message with recommendations.

## Recovery

- A pilot times out at its budget: mark `INCONCLUSIVE`, record what it did show, and ask whether to spend more.
- A pilot fails for setup reasons (data path, crash): fix the setup once; a second failure goes to `aster-debug` or the person.
- Every pilot is `INVALIDATED`: report which assumption failed and stop planning the study.
- Stop and ask the person when a verdict would change the paper's claim, when a pilot needs more than its budget to be decisive, or when the idea has no number that could prove it wrong.
