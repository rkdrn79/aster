---
summary: Three simulated reviewers (R1, R2, R3) demand experiments; record and resolve each request before showing the plan.
when: A plan draft exists and is about to be shown, or the person asks what reviewers will ask for.
triggers:
  commands: ['(cli\.mjs|aster research)\s+plan\s+premortem\b']
  prompt:
    [
      pre-mortem,
      reviewer pre-mortem,
      what will reviewers ask,
      simulate reviewers,
      premortem brief,
      premortem resolve,
      likely reviewer request,
      reviewer requests,
      simulate three reviewers,
      three reviewers,
      what they will ask for
    ]
  ko:
    [
      리뷰어 사전 점검,
      리뷰어가 물어볼 것,
      사전 부검,
      예상 리뷰어 요청,
      리뷰어가 어떤,
      미리 예상,
      요구할지
    ]
---

<!-- Original Aster text. -->

# Reviewer pre-mortem

Before the plan is shown, three simulated reviewers read the method, the claims and the plan and demand experiments. `node H/cli.mjs` is the research harness; `H` is the parent folder of the path `aster research harness-path` prints.

## Why

Plans written without it cover the paper's own experiments but miss what reviewers ask for. In the bench (Aster's blind test of plans for 16 accepted papers), strict recall of reviewer requests rose from 37% to 52% (14 of 16 tasks up). By category: cost or runtime requests 59% to 88%, more-datasets requests 0% to 44%, sensitivity 23% to 46%, generalization 13% to 33%, missing baseline 33% to 45%. The bench ran the pre-mortem inside the planning agent's own context (no subagent was available; all 16 agents noted it), so a fresh context should do at least as well.

## Do

1. Print each brief: `node H/cli.mjs plan premortem brief --reviewer R1`, then R2 and R3. The brief holds the plan digest, the Library, your `baselineSearch.closest` and how often reviewers ask each category.
2. The three reviewers: R1 is the closest-prior expert (baselines, fairness, hyperparameters, metrics); R2 judges breadth and practicality (datasets and domains, the method's cost, model variety, leakage); R3 judges evidence and mechanism (claim gaps, ablations, analysis, seeds, tests, human evaluation).
3. Share of papers with at least one request (682 reviews of 167 papers): missing baseline 74%, analysis 71%, dataset or domain 70%, cost 59%, claim gap 58%, ablation 48%, hyperparameters 47%, unfair comparison 42%, metric 31%, model variety 26%, seeds 14%, leakage 7%, human evaluation 7%, statistical test 6%. Category ids: `missing-baseline`, `analysis`, `missing-dataset`, `cost`, `claim-gap`, `missing-ablation`, `hyperparameters`, `unfair-comparison`, `metric`, `model-variety`, `seeds`, `leakage`, `human-eval`, `statistical-test`.
4. Run each brief in a fresh context: a subagent, or another Aster agent through `aster-orchestration`. When you cannot, play each reviewer in turn from its brief alone, and do not defend the plan while you do.
5. Record each reviewer's output with `plan premortem record --file -`: `{"reviewer":"R1","requests":[{"category":"missing-baseline","request":"…","why":"which claim or gap","likelihood":"high|medium|low","names":["methods or datasets named"]}]}`. `high` means more likely than not, `medium` about one in three.
6. Resolve every request with `plan premortem resolve --file -`: `{"resolutions":[{"id":"PM3","as":"plan|out-of-scope|ask","items":["cell or item IDs"],"reason":"…","costGpuHours":18}]}`.
   - `plan`: add or point to the cells that answer it (`items`).
   - `out-of-scope`: a written reason; it joins `scope.outOfScope`.
   - `ask`: it costs more than fits, or only the person can judge it. Add its cells anyway, give the cost and the reason; the person includes it or leaves it out.
7. A likely request (`high` or `medium`) for a missing baseline, a missing dataset or domain, an ablation of a core component, or the method's own cost makes its cells `must`, whatever tier you wrote: these are what reviewers ask for most and what cuts removed in trials. Never set such a request out of scope for cost; resolve it as `ask`. When the must tier then exceeds the budget, say so plainly and ask for more compute or for the person's cuts.
8. At most two rounds. After a revision run the briefs again only for what changed, and list what stays open in the reply.
9. Findings: `plan.premortem-missing` fails when nothing is recorded. `plan.review-uncovered` warns for an unresolved request, an `ask` or `out-of-scope` without a reason, a `plan` resolution without items, or a common category no reviewer raised (waive one with a reason in `premortem.notApplicable`). `plan.demand-dropped` warns when the agent set a likely demand out of scope.

## Don't

- Do not skip R2 or R3 because the plan looks complete; each category is asked by a different reviewer.
- Do not resolve a request as `plan` without naming the cells.
- Do not shrink a reviewer's request to fit the budget; keep it whole and show its cost.
- Do not defend the plan while playing a reviewer.
- Do not run a third round; open items go to the person.

## Checklist

- [ ] R1, R2 and R3 each ran from their own brief, in a fresh context when one was available.
- [ ] Every request has a resolution with a reason or items.
- [ ] No likely baseline, dataset, core-ablation or cost request is `out-of-scope` for cost.
- [ ] `ask` items carry `costGpuHours` and appear in the reply to the person.

## Recovery

- No subagent is available: play the reviewers one at a time from each brief, record, then resolve.
- A reviewer returns only requests the plan already covers: record them as `plan` with the cell IDs; do not invent weaker ones.
- The must tier no longer fits after promotion: show the fit line of `plan overview` and the first cuts with what each loses.
- Stop and ask the person when a request needs data or compute you cannot cost, when two reviewers' demands conflict, or after the second round if likely requests remain open.
