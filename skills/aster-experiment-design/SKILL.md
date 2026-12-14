---
name: aster-experiment-design
description: "Plans a paper's experiments before anything runs: baselines, ablations, seeds, compute budget, reviewer pre-mortem. Use when planning experiments for a paper or new idea, a feasibility spike or a paper reproduction (실험 설계, 베이스라인). Not for launching Runs (aster-runs) or analysing results (aster-analysis)."
metadata:
  display-name: Aster experiment design
  short-description: Plan experiments with a reviewer pre-mortem
---

# Experiment design

Follow `aster-core` too: `H` below is the harness folder it explains, and `run exec`, claims and the quality gate come from it. The plan sits above Experiments: each question becomes one Experiment, each matrix cell one proposal, and nothing runs until the person approves.

## Rules

1. Nothing runs until the person approves the plan; each matrix cell is one proposal that waits for its own approval.
2. Decisions are the person's: never approve a plan, a stage, a proposal or a finding, never state the budget for them, and never set a claim to supported, weakened or refuted (`plan approve`, `plan budget` and `plan propose-stage` are refused in agent sessions).
3. Never invent a budget. Record the person's numbers with `"source": "user"`; with none given use `"source": "unknown"` and let the must, should and could tiers carry the cost.
4. Run `plan check` before `plan submit`; never delete a claim to pass a check without telling the person.
5. Find the closest prior methods by search, not from memory; re-run strong baselines, reproduce the published number in S0, give every arm the same tuning trials.
6. A likely reviewer request for a missing baseline, dataset or domain, a core ablation or the method's cost makes its cells must. Never set it out of scope for cost: resolve it as `ask`.
7. Every cost carries a source (a prior Run, the paper, a measurement, or `plan estimate`), and tuning trials count in it.
8. Keep the plan readable: about 30 cells, at most 3 could cells, no cell that decides nothing.
9. At most two pre-mortem rounds; list what stays open. End your turn with one screen (under about 600 words), not the whole plan.
10. Sealed folders (`sealed`, `.sealed`, `.aster/evaluator`) are read-only.

Read `aster-core` `references/experiment-agent.md` if you are the research agent of one Experiment rather than planning a set. Read `aster-rebuttal` if the plan answers reviewer requests.

Models already add seeds, variance, simple baselines and validation-only tuning (measured in Aster's blind test of plans for 16 accepted papers, "the bench"). The steps below target what they miss: cost, order, gates, stopping rules, a minimum effect, an out-of-scope list, reproduced baselines, equal tuning trials, the closest prior methods and the datasets reviewers name.

## Route

Open a reference as `references/<topic>.md` beside this file, or run `aster skills get aster-experiment-design --reference <topic>`.

| Situation                                                                | Reference                                 | Read it when                                                   |
| ------------------------------------------------------------------------ | ----------------------------------------- | -------------------------------------------------------------- |
| Write or change the plan JSON, read a `plan.*` finding, stages and gates | `references/plan-format.md`               | you run `plan new` or `plan set`                               |
| Closest prior methods, baseline roles, fair comparison                   | `references/baselines.md`                 | you list baselines or a reviewer says one is missing or unfair |
| Ablations, mechanism probes, hyperparameter sensitivity                  | `references/ablations.md`                 | you plan which component matters and how to show it            |
| Seeds, repeat unit, variance, win rule, judge validation                 | `references/seeds-and-statistics-plan.md` | you set `statistics` before any Run                            |
| Compute, cost basis, tiers, cuts, stopping rules                         | `references/compute-budget.md`            | you record compute, cost cells or the plan does not fit        |
| Datasets, metrics, protocol, leakage, sealed folders, cost measurements  | `references/eval-protocol.md`             | you choose data and the one rule every arm follows             |
| Three simulated reviewers and their requests                             | `references/reviewer-pre-mortem.md`       | the draft is ready to be shown                                 |
| Audit what was actually trained                                          | `references/experimental-rigor.md`        | the plan builds on existing Runs, a draft or a rebuttal        |
| Reproduce a paper or a baseline                                          | `references/reproduce-a-paper.md`         | the task is "reproduce this paper" or S0 needs a reproduction  |
| A loop of variants as a tree of Runs                                     | `references/experiment-tree.md`           | you plan or supervise sweeps, tuning rounds or ablation chains |
| Dependent Runs, analysis, figures, writing as a graph Aster runs         | `references/research-graph.md`            | Aster should run several dependent steps after your turn ends  |
| Untested idea, pilots, the questions to ask first                        | `references/feasibility-spike.md`         | the idea may not work, or before you ask the person anything   |

## Workflow

Five steps; each heading keeps its old section name.

## 0. Read, ask, and find the closest prior methods

- [ ] Read `context`, the manuscript's abstract, contributions and method, existing Experiments and Runs, `plan list`, and `plan costs` (your first cost basis).
- [ ] Ask at most five questions, in one numbered message with a recommended answer each (`references/feasibility-spike.md`), only for what you cannot infer: compute (GPU-hours or GPUs x days) and deadline, team size, venue, must-have baselines or datasets, the codebase, what would make them drop the idea.
- [ ] Record compute exactly as given: `"gpus": 4, "days": 10` counts 4 x 10 x 24 GPU-hours, `reserve` 20% unless they say otherwise (`references/compute-budget.md`).
- [ ] `node H/cli.mjs papers search "<what the method does>"` for the 3 to 5 closest published methods; record them in `baselineSearch.closest`; `plan submit` asks Aster to keep each in the Library (`library add --why`) (`references/baselines.md`).

## 1. Draft

- [ ] `plan new --title "<paper or question>" --file -`; change with `plan set --merge --file -`; `plan show` prints plan.md (`references/plan-format.md`).
- [ ] Claims to questions with a minimum effect; components to ablations; baselines; datasets, metrics, protocol; seeds and statistics; cost basis; matrix with stages S0 to S4, numeric gates and stopping rules; tiers and fit (the matching references in Route).
- [ ] Idea untested: pilot first. Paper to reproduce: `references/reproduce-a-paper.md`.

## 2. Reviewer pre-mortem

- [ ] `plan premortem brief --reviewer R1` (then R2, R3), each in a fresh context; `plan premortem record --file -`; `plan premortem resolve --file -` with `plan|out-of-scope|ask` (`references/reviewer-pre-mortem.md`).
- [ ] A likely request makes its cells must; ask-items carry their cost.

## 3. Check and revise

- [ ] `plan check` reports `plan.*` findings: `fail` blocks `plan submit`, `warn` needs a fix or a reason, `info` is shown. Fix by changing the plan or writing the reason the check asks for. Then pre-mortem again only for what changed; at most two rounds.

## 4. Submit and present

- [ ] `plan submit` (refused while a fail remains). End your turn with one screen under about 600 words (Aster shows the plan in its Plan view; `plan show` prints it): the claims, questions and stages table with each claim's weakest link; the closest prior methods and how each is handled; the cost against their compute (the fit line of `plan overview`) and the first cuts with what each loses; the gates and what happens if each fails; the pre-mortem requests resolved as ask, with cost; the top three risks; the decisions you need.
- [ ] The person decides in Aster's Plan view: compute, cuts (each shows which claims lose evidence and which likely reviewer requests go unanswered), ask items, approval. Approval pins the revision and proposes the first stage's cells; later stages follow after their gates.
- [ ] After approval, run cells in plan order (follow `aster-runs` when a Run ends), write the analysis that decides each gate, and report it. A failed gate or a surprise: stop, revise the plan, submit again.

## Gotchas

- A whole-plan `plan set` replaces everything and bumps the revision; in the bench it dropped the pre-mortem. Use `--merge`.
- `papers search` needs every word to match: use several short queries. Take arXiv ids and DOIs from results, never from memory (13 of 16 bench agents wrote them from memory).
- With no web or search tool, say so and ask the person for their must-have baselines. A reply of the whole plan is the failure: one screen.
- Plans that fit their compute rose from 6 of 12 to 16 of 16 once costs came from a cost basis and cuts were listed; padding with could cells cost focus (51 cells fell to 33 with tiers).
- The closest method is usually compared already; the misses are second-tier baselines such as MiniRocket, DLinear, ER-ACE, Group-DRO style, and hyperparameter sensitivity: plan both explicitly.

## Good / bad

- Bad: "Budget: 600 GPU-hours over 3 weeks" with no source. Good: `"source": "unknown"` and a tier table that shows must, should and could in GPU-hours, so the person picks.
- Bad: dropping a requested baseline or the second dataset because it is costly. Good: resolve it as `ask` with its GPU-hours.

## Recovery

- `plan check` still fails after a fix: read the finding's pointer, change that field with `plan set --merge`, rerun.
- The must tier exceeds the budget: say so plainly, show the first cuts and what each loses, and stop for the person.
- A gate fails or a pilot is `INVALIDATED`: stop, revise the plan, and tell the person what changed.
- Stop and ask the person when compute, deadline or must-have baselines are unknown and cannot be inferred, or when a main claim cannot be tested.

## Do not use when

- Launching, waiting on or debugging a Run: use `aster-runs`, or `aster-debug` for failures.
- Statistics, tables and seeds of finished Runs: use `aster-analysis`; a tuning loop on one Experiment is `aster-research-loop`.
- Writing the replies to reviewers or the paper text: use `aster-rebuttal` or `aster-writing`.
