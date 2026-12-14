---
summary: Find the closest prior methods, pick baseline roles, and make the comparison fair with reruns and equal tuning.
when: You list baselines, search for the closest prior methods, or a reviewer says a baseline is missing or unfair.
triggers:
  commands:
    ['(cli\.mjs|aster research)\s+papers\s+search\b', '(cli\.mjs|aster research)\s+library\s+add\b']
  prompt:
    [
      baselines,
      closest prior method,
      missing baseline,
      unfair comparison,
      papers search,
      baselinesearch,
      equal tuning,
      reproduce the baseline,
      strong baseline,
      copied numbers,
      prior methods must,
      compare against,
      search arxiv,
      closest ones,
      same tuning trials,
      tuning trials,
      comparison is unfair
    ]
  ko: [비교 대상, 공정한 비교, 가장 가까운 선행 연구, 튜닝 횟수, 베이스라인 후보, 베이스라인 선정]
---

<!-- Original Aster text. -->

# Baselines and fair comparison

Choose what the method is compared against, and make each comparison one a reviewer cannot call unfair. `node H/cli.mjs` is the research harness; `H` is the parent folder of the path `aster research harness-path` prints.

## Why

Reviewers ask for a missing baseline in 74% of papers and call a comparison unfair in 42%. In the bench (Aster's blind test of plans for 16 accepted papers) the very closest method was already compared in about 90% of plans, with or without a search. The misses were second-tier baselines that reviewers name: simple strong ones such as MiniRocket, DLinear, ER-ACE, Group-DRO style. Searching raised the closest methods recorded from 0 to 6.6 per plan but left coverage of reviewer-named baselines near half.

## Do

1. Search before drafting for the 3 to 5 published methods closest to this one (same problem, same mechanism, or the method it extends): `node H/cli.mjs papers search "<what the method does>"`. It searches arXiv by relevance and every word must match, so run several short queries (the problem, the mechanism, a known method's name), quote phrases, and narrow with `--max N` or `--before YYYY-MM-DD`. Also read the project Library (`paper/references.bib`, `.aster/library/`) and the manuscript's related work.
2. Take each arXiv id or DOI from a search result. In the bench 13 of 16 agents wrote ids from memory.
3. No web and no search tool: say so, and ask the person for their must-have baselines before you plan. Mark a baseline list built from memory as unverified.
4. Record each paper in `baselineSearch.closest` as `{"method", "title", "arxiv" or "doi", "year", "why", "claim"}`, then compare against it (`"baseline": "B2"`, role `closest-prior`) or write why not (`"reason"`). `plan submit` asks Aster to keep each in the Library (`library add --why "closest prior method for <claim>"`, skipping any already asked); the person's setting decides. `plan.closest-prior-missing` and `plan.closest-prior-unresolved` fail; `plan.closest-prior-few`, `plan.closest-prior-unidentified` and `plan.baseline-search-missing` warn.
5. Add the strongest recent method on these datasets (leaderboards, papers citing the closest method) and the simple strong baseline of the field. List where you looked in `baselineSearch.sources`. Every candidate ends in `baselines` or `notCompared` with a reason.
6. Give each baseline a role: `strongest-recent`, `closest-prior`, `simplest`, `no-training-floor`, `ablated-self`, `input-ablated`, `oracle`, `standard-recipe`. The plan needs a strongest-recent (or standard-recipe) and a simplest or no-training-floor one, or `plan.baseline-roles` fails.
7. Fairness per baseline: `source` (`rerun-official-code`, `reimplemented`, `copied`) and `fairness` with `sameData`, `sameBackbone`, `trainingBudget` and `tuning` (`trials`, `space`, `selectionSplit`). Missing pieces raise `plan.budget-asymmetric`.
8. Equal tuning: `hyperparameters.methodTrials` equals every re-run baseline's `trials`; a different count needs `asymmetryReason` (`plan.tuning-asymmetric` fails otherwise). Count the trials in the cost, and add `saturationCheck`: one cheap cell with 3 to 10 times the trials for the strongest baseline.
9. Re-run strong baselines with your recipe and reproduce the published number in S0: `reproduce` with the S0 `cell` and a `tolerance` such as "within 3% of the published number", and the same line as the S0 gate. Without it `plan.baseline-not-reproduced` warns.
10. A copied number names `copiedFrom` (paper and table) and never supports an improvement alone; re-run at least one strong baseline (`plan.copied-supports-claim`). Copied rows often use another protocol.
11. For each re-run baseline list the non-core differences from the method's codebase (data augmentation, normalisation, optimiser tricks) and equalise each or make it a factor; in one study nine undocumented code-level tricks mattered about twice as much as the core algorithm.

## Don't

- Do not drop a closest or reviewer-named method because it is costly; resolve it as `ask` with its cost.
- Do not tune only the method: arms that search different knobs, or a decoding setting picked on test data, void the comparison.
- Do not give a baseline a weaker backbone or shorter training than the method without a written reason.
- Do not compare against a number from a paper that used another split or metric variant.

- **"The paper's number is public"**: Recipe alone can explain a large share of a gap (ConvNeXt: 2.7 points of it). Re-run and reproduce.
- **"Same tuning budget"**: `plan.tuning-asymmetric` compares trial counts; write one number per arm.

## Checklist

- [ ] 3 to 5 closest methods each sit in `baselines` or carry a `reason`, with an id taken from a search result.
- [ ] A strongest-recent and a simplest or floor baseline exist.
- [ ] Every re-run baseline has equal `trials` or an `asymmetryReason`, and a `reproduce` cell with a tolerance.
- [ ] Every copied number has `copiedFrom` and is not the only support for a claim.

## Recovery

- `papers search` returns nothing: shorten the query to the core noun phrase; drop words, since all must match.
- A baseline cannot be reproduced within tolerance: keep the gap visible, state the likely cause, ask whether to continue with it.
- Stop and ask the person when no search tool exists, when the closest method has no public code and a reimplementation costs more than the plan's slack, or when two sources disagree about the baseline's published number.
