---
summary: 'Reproduce a paper in stages: code inventory, gaps with provenance, smoke tiers, replication with labelled results.'
when: The person asks to reproduce or re-run a paper, or a plan needs a baseline reproduced against its published number.
triggers:
  prompt:
    [
      reproduce the paper,
      replicate the results,
      re-run the paper,
      reproduce table,
      paper has no code,
      missing hyperparameters,
      smoke test,
      matched within,
      reproduce a baseline
    ]
  ko:
    [
      논문 재현,
      재현 실험,
      코드 없는 논문,
      하이퍼파라미터 누락,
      스모크 테스트,
      재현하고 싶,
      똑같이 재현,
      결과를 똑같이,
      공개가 안,
      대체가 필요
    ]
---

<!-- Adapted for Aster from fcakyon/labrat @d83dd28b (MIT, (c) 2026 Fatih Cagatay Akyon): reproduce with its stage files, paper-check and code-release. Rewritten for Aster; ML sections are Aster's own. -->

# Reproduce a paper

From "reproduce this paper" to a replication run with a measured gap. `node H/cli.mjs` is the research harness; `H` is the parent folder of the path `aster research harness-path` prints. Stages in order; do not advance until the current one passes.

## Why

Papers hide their hyperparameters in one phrase ("AdamW, 100 epochs") and ship partial code. Reproductions fail on values nobody wrote down, and a gap with no recorded cause cannot be told from a real disagreement.

## Do

1. Acquire: `node H/cli.mjs experiment --name reproduce-<paper>`, then `library add --arxiv <id> --why "paper to reproduce"`. `papers search` returns arXiv metadata and abstracts only; read the full PDF. Copy verbatim the method sections, hyperparameter tables, algorithm boxes, loss equations with their numbers, result tables, and any sentence with "we found" or "in our experiments". List open questions (optimizer betas "default", augmentation order, an appendix missing from the arXiv version). Keep notes as markdown under `.aster/experiments/<slug>/analysis/` and record each with `analysis add`.
2. Code: use the paper's link after checking it links back; else `gh search repos "<title fragment>"`. Shallow clone and inventory: model, data loaders, augmentation, loss, training loop, optimizer and schedule, eval scripts, checkpoints, configs, instructions (present, path, note). Compare architecture and dimensions with the paper's figures and tables. The code is the source of truth, but note a paper claim that depends on a feature the code lacks.
3. Gap analysis: give every value for optimizer (peak lr, schedule, warmup, weight decay, betas, eps, clipping), batch (per device, devices, global, accumulation), schedule (epochs, steps, eval and save interval), augmentation in order, each loss term with its coefficient and equation number, and tricks (label smoothing, mixup or cutmix, stochastic depth, EMA decay, mixed precision, distillation temperature, initialisation). Tag each: `[paper s4.1]`, `[code path:line]`, `[venue convention]`, `[framework default]`, `[guess: reason]`. More than 30% guesses means the reproduction will be approximate; say so. Have a second reader confirm each `[paper ...]` tag is in that section.
4. Implement with the least new code: match the repo's idioms, write the config first and commit it (hyperparameters live in the config, not in CLI flags or env), one commit per gap citing its source. Do not refactor or fix bugs that do not block the run; the published result came from the code as written. A 10-iteration debug run must exit cleanly.
5. Data: look for the dataset on Hugging Face, else the official source; compare sample counts with the paper; write down split conventions ("train" may mean train plus validation). For a private dataset ask the person before substituting: same task type, modality and scale, preferably one the paper's related work cites; record the justification, bias caveats and the effect (absolute numbers differ, relative comparisons still hold, claims tied to the original data cannot be checked).
6. Smoke tiers, launched through `run exec`, each cheap. Tier 1, one batch forward in train and eval mode: finite loss, gradient norm above 0, finite output of the right shape, initial loss within 2 times the expected (cross-entropy over K classes is about ln K, ln 1000 is 6.9). Tier 2, one optimizer step: loss falls on the same batch, nothing becomes NaN; likely causes if not: lr too low, clipping at 0, sum against mean, eval mode or frozen batch norm. Tier 3, about 20 iterations on a tiny batch (the S0 overfit-a-batch check): the 5-iteration rolling mean falls (allow 5% bumps), no NaN, final loss at least a decimal below the first. On failure do not restart with another config: read `aster research log show --run <exp>/<run>` and follow `aster-debug`.
7. Replicate: in the plan, `reproduce.cell` names the S0 cell and `tolerance` is set before the run. Run the main result once at minimum; ideally 3 seeds plus one run per ablation the paper treats as load-bearing. Compare at the paper's reported epochs or checkpoints, not only the final number. Report absolute deltas with one label per metric: `[matched within X pp]` (inside the paper's variance, or without one, 0.5 pp on top-1 and 1 pp on noisier metrics), `[gap, hypothesis: ...]`, or `[fundamental disagreement, see X]`.
8. Before you call it matched, check evaluation integrity: leakage between splits, off-by-one metric code, micro against macro averaging, zero division, a number the eval script cannot reproduce. Record a config that matches the paper, documented seeds, hardware and a single train command so another person can rerun it.

## Don't

- Do not fill a missing value from memory without a `[guess: ...]` tag.
- Do not substitute a dataset silently.
- Do not adjust numbers or the tolerance to make a run match.
- Do not compare your final epoch with the paper's mid-training number.
- Do not fix the original code's bugs before the first reproduction.

## Checklist

- [ ] Every hyperparameter has a value and a provenance tag; the guess share is stated.
- [ ] The config is committed and matches the gap table; the debug run exits cleanly.
- [ ] All three smoke tiers passed before the replication run.
- [ ] Each metric has absolute deltas and one of the three labels.

## Recovery

- No official code: build from the gap table and say that the result is a reimplementation.
- A smoke tier fails: stop at that tier and debug; a later tier cannot pass by luck.
- A gap remains: write the hypothesis (batch size and lr not rescaled, different augmentation order) and run the cheapest cell that tests it.
- Stop and ask the person when the dataset is private or gated, when more than 30% of values are guesses, when a full run exceeds the S0 budget, or when the result disagrees with the paper in a way config differences cannot explain.
