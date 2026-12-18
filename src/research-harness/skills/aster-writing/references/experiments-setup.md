---
summary: Write the experimental setup from Runs, claims and the plan, covering questions, baselines, metrics and run details.
when: Drafting or revising the experimental setup, baselines, metrics or implementation details of the experiments section.
triggers:
  commands:
    - writing\s+(?:check|outline|skeleton\s+\w+)\b.*--section\s+experiments\b
  paths:
    - '**/sections/*setup*.tex'
    - '**/sections/*experiment*.tex'
    - '**/sections/*evaluation*.tex'
  kinds:
    - experiments
    - setup
    - experimental-setup
  prompt:
    - experimental setup
    - experiment setup
    - baselines paragraph
    - datasets and metrics
    - evaluation protocol
    - implementation details
    - hyperparameters in the paper
    - compute budget statement
    - experimental details
    - how many seeds
    - how we chose the splits
    - sections/setup.tex
  ko:
    - 실험 설정
    - 실험 세팅
    - 베이스라인 설명
    - 평가 지표 설명
    - 구현 세부사항
    - 하이퍼파라미터 서술
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing (phase5-paper-drafting and checklists) @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors); rewritten for Aster. -->

# Experiments: setup

## Why

A setup written from memory omits what reviewers ask for first (splits, hyperparameters, seeds, compute) or describes baselines the paper never ran. In the writing bench the agent often withheld numbers it could have read from the manuscript's tables or `data/`; the setup is where those sources are gathered. Published papers that state their questions up front (DPO, LoRA, FlashAttention) use them as subsection titles.

## Do

1. Read the sources first: `node H/cli.mjs context`, `node H/cli.mjs claim list`, `node H/cli.mjs run show <experiment>/<run>` for each Run behind a result, `node H/cli.mjs brief show --experiment <slug>` (question, primary metric, baseline, dataset and evaluator revision, seeds), `node H/cli.mjs plan show` and `plan costs` for the plan and GPU-hours, and the manuscript's tables and `data/` files the results come from.
2. List the questions the experiments answer: one per introduction claim and contribution, plus one per design choice the method says is validated. Show the list and put it in the skeleton's `QUESTIONS` line; wait for the person's yes only when they asked to check first. When there are several claims, make each question a subsection title.
3. Describe the setup in this order: datasets (with splits and sizes); baselines, generous ones, with one clause on why each is fair (same data, same compute, tuned comparably; an upper-bound oracle is fine when labelled as one); metrics, justified before any result; one declared default setting that the ablations vary.
4. State what a reviewer needs to reproduce, each from a recorded source: how splits were made, hyperparameters and how they were chosen (search ranges), number of seeds and what the error bars are (standard deviation or standard error), hardware (GPU type and count), time per run and total compute. Take them from the Run configs (`run show`), the brief and the plan; a value no source holds is a placeholder, not a guess.
5. Send long tables of hyperparameters, prompts and per-dataset details to the appendix, and point to them (`\cref{app:hparams}`).
6. Copy a number from a table or data file as printed, with a comment naming it (`% source: tab:main, LLaMA-7B row`); record a number from a Run with `claim add` (the numbers-and-claims guidance is in the aster-writing Route table). Configuration values that are not results can be waived on their line: `% writing-check: allow WC-NUMBER batch size, not a result`.
7. If a baseline, ablation or seed count the questions need is missing, report it and hand it to `aster-experiment-design`; do not write the setup as if it existed.
8. Run `node H/cli.mjs writing check --file <tex> --section experiments`, fix, then score the self-critique rubric.

## Do not

- Describe a baseline, split or seed count that no Run, plan or table shows.
- Pick weak baselines or skip the closest prior method; a loss to a strong baseline is explained in the results, not hidden by omission.
- Justify a metric after showing the numbers.
- Put results in the setup; it says what was run and why, the next subsections say what happened.
- Leave configuration numbers unwaived; `writing check` flags a result-like number with no claim (WC-NUMBER).

## Checklist

- [ ] A confirmed `QUESTIONS` line exists, and every introduction claim and validated design choice has one.
- [ ] Every baseline has a source (Run, plan or citation) and a clause on fairness.
- [ ] Splits, hyperparameters and their selection, seeds, error-bar definition and compute are stated or marked as placeholders.
- [ ] Every number has a claim or a `% source:` comment.
- [ ] Missing baselines or ablations were reported to the person.

## Recovery

- A Run has no recorded config: say so in the hand-off and describe only what the brief and the manuscript state.
- The brief and the manuscript disagree on a value: keep the manuscript, list the conflict.
- The compute budget is unknown: leave `\todo{evidence: GPU type and hours}`; never estimate it in the text.
