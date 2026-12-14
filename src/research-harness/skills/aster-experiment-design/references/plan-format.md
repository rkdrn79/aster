---
summary: The plan JSON with every field, plan set --merge, what plan check findings mean, and the order of work.
when: You write or revise a plan, or read a plan.* finding from plan check.
triggers:
  commands: ['(cli\.mjs|aster research)\s+plan\s+(new|set|show|check|list)\b']
  paths: ['**/.aster/plans/**', '**/research/plans/**']
  prompt: [plan json, plan new, plan set, plan check, stages and gates, stopping rule]
  ko: [실험 계획 작성, 플랜 점검, 단계와 게이트]
---

<!-- Original Aster text. -->

# Plan format and order of work

`node H/cli.mjs` is the research harness; `H` is the parent folder of the path `aster research harness-path` prints.

## Why

These fields close the gaps models leave: falsifiable questions, a minimum effect, cost, order, gates, stopping rules, out-of-scope.

## Do

1. Create: `node H/cli.mjs plan new --title "<paper or question>" --file -`, JSON on stdin:

<!-- prettier-ignore -->
```json
{
  "method": "…",
  "scope": {"target":"ICLR","compute":{"gpus":8,"days":3,"hardware":"8x A100","source":"user|compute-policy|unknown","reserve":0.2},"team":{"people":2,"weeks":6},"outOfScope":[{"item":"irregular series","reason":"…"}]},
  "claims": [{"id":"C1","text":"…","kind":"performance|generality|mechanism|efficiency|robustness|analysis","weight":"main|secondary","evidence":["Q1"],"status":"planned|argued-only"}],
  "questions": [{"id":"Q1","claim":"C1","text":"…","hypothesis":"…","predictionIfFalse":"…","minEffect":"2% MSE or 0.5 seed std","experiment":"<slug>"}],
  "methodComponents": [{"id":"M1","name":"…","ablation":"A1"},{"id":"M2","name":"…","ablation":"none","reason":"…"}],
  "baselines": [{"id":"B1","name":"…","role":"strongest-recent|closest-prior|simplest|no-training-floor|ablated-self|input-ablated|oracle|standard-recipe","why":"…","source":"rerun-official-code|reimplemented|copied","copiedFrom":null,"reproduce":{"cell":"S0.reproduce-B1","tolerance":"within 3%"},"fairness":{"sameData":true,"sameBackbone":true,"trainingBudget":"same epochs","tuning":{"trials":20,"space":"lr x wd","selectionSplit":"val"}}}],
  "notCompared": [{"name":"…","reason":"…"}],
  "baselineSearch": {"sources":["papers search","project Library","related work","leaderboards"],"closest":[{"method":"InfoTS","title":"…","arxiv":"2303.11911","year":2023,"why":"…","claim":"C1","baseline":"B2"},{"method":"…","title":"…","doi":"10.…","year":2024,"why":"…","reason":"why it is not compared"}]},
  "datasets": [{"id":"D1","name":"…","role":"main|heldout|ood|stress|sanity","why":"…","splits":{"select":"val","report":"test"},"replaces":null}],
  "metrics": [{"name":"mse","direction":"minimize","split":"test","primary":true,"why":"…"}],
  "statistics": {"seedsMain":5,"repeatUnit":"seed|seed+split|whole-sweep","variance":"std|se|ci95|bootstrap-ci","test":"paired-bootstrap","testReason":null},
  "hyperparameters": {"selectionSplit":"val","methodTrials":20,"tuningCostIncluded":true,"saturationCheck":"…","sensitivity":[{"knob":"beta","levels":[0.01,0.1,1]}]},
  "protocol": {"checkpoint":"last epoch","decoding":"…","sharedByAllArms":true},
  "matrix": [{"cell":"S0.reproduce-B1","stage":"S0","question":"Q1","purpose":"sanity|pilot|main|ablation|sensitivity|tuning|cost|analysis|heldout|generality|judge-validation","tier":"must|should|could","factors":{"method":"B1","dataset":"D1"},"compareTo":[],"seeds":1,"cost":{"gpuHoursEach":0.5,"source":"prior-run|paper|measured|timing-cell|estimate"},"expect":"…","command":"node H/cli.mjs run exec --experiment <slug> --name … -- …","cutReason":"…"}],
  "ablations": [{"id":"A1","component":"M1","structure":"remove|swap|sweep|stepwise|factorial|add-on-top","default":"full method","budget":"100 epochs","cells":["S3.abl-M1"]}],
  "costBasis": [{"what":"100 epochs on ETTh1, 1 A100","gpuHours":0.5,"basis":"prior Run ts-aug/run-12"}],
  "costMeasurements": [{"id":"K1","what":["wall-clock per epoch","peak memory"],"methods":["ours","B1"],"protocol":"…","cell":"S4.cost"}],
  "analysis": [{"id":"N1","kind":"failure-cases|slices|mechanism-probe|qualitative|sensitivity|contingent","question":"…"},{"id":"N2","kind":"contingent","trigger":"after S2: any setting where ours loses or ties","question":"why?","budgetGpuHours":10}],
  "leakageChecks": [{"what":"…","how":"…"}],
  "humanEval": {"needed":false,"reason":"…"},
  "stages": [{"id":"S0","name":"sanity","budgetGpuHours":2,"gate":"B1 within 3% of paper"}],
  "decisionPoints": [{"after":"S1","if":"…","then":"…","else":"…"}],
  "stoppingRules": ["stage budget spent: stop and ask","3 failed Runs of one cell: checkpoint","gate fails twice: back to draft"],
  "risks": [{"text":"…","mitigation":"…"}]
}
```

2. Change: `plan set --file -` replaces the whole plan; `plan set --merge --file -` replaces only the top-level fields sent. Each change bumps the revision and returns the plan to draft. A whole-plan `plan set` dropped the pre-mortem in the bench; use `--merge`. `plan show` prints plan.md.
3. Claims to questions: each main claim gets a `hypothesis`, the result that would count against it (`predictionIfFalse`) and a `minEffect` in metric units or seed spread. A claim you will not test is `argued-only`.
4. Plan failure cases, a slice or mechanism analysis, and a `contingent` analysis (`trigger`, reserved `budgetGpuHours`) for "why is it weaker on X".
5. Matrix: a cell is one configuration x N seeds with a question, a purpose, `compareTo` cells differing only in the named factor, and a sourced cost. Write `command` when known (else the approved proposal goes to a Workbench chat) and a `cutReason` for cells to cut first. Stages: S0 sanity (reproduce a baseline, check the evaluation, overfit a batch, timing), S1 cheap falsifier, S2 main, S3 ablations and sensitivity, S4 generality, cost, analysis. Each stage gets a numeric gate, each decision point both branches, the plan stopping rules.
6. Read `plan check` (other `plan.*` ids sit with their topic): `fail` blocks `plan submit`, `warn` needs a fix or the reason it asks for. Here: `fail` `plan.claim-unmapped`, `plan.hypothesis-unfalsifiable`, `plan.min-effect-missing`, `plan.no-sanity-stage`, `plan.gate-missing`; `warn` `plan.question-orphan`, `plan.order-not-cheap-first`, `plan.no-cheap-falsifier`, `plan.no-stopping-rule`, `plan.over-engineered` (over 12 cells in a stage or 30 in all), `plan.out-of-scope-empty`, `plan.analysis-missing`, `plan.contingent-analysis-missing`.

## Don't

- Do not delete a claim to clear a finding; mark it `argued-only` and tell the person.

## Checklist

- [ ] Every main claim has `hypothesis`, `predictionIfFalse` and `minEffect`; S0 is cheapest and gated.
- [ ] `plan check` ran after the last `plan set` and shows zero `fail`.

## Recovery

- A schema error from `plan set`: fix the field it names, resend with `--merge`.
- Stop and ask the person when a gate cannot be a number, a claim needs a result you cannot name in advance, or the plan cannot fit their compute without dropping a main claim.
