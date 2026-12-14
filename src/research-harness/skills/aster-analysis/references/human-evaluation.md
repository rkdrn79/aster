---
summary: 'Human or agent-judged evaluation: sample size, controls, agreement metric, judge validation, Aster rate commands.'
when: You plan, run or report ratings by people or by an agent judge, or use a judged metric for a result.
triggers:
  commands: ['rate (add|list|summary)']
  prompt:
    [
      inter-annotator agreement,
      cohen kappa,
      krippendorff alpha,
      llm as judge,
      judge validation,
      how many annotators,
      blind a/b,
      attention checks,
      agreement metric,
      human raters,
      annotators,
      human evaluation design,
      design a human eval,
      human eval design,
      llm judge
    ]
  ko:
    [
      휴먼 이밸,
      평가자 일치도,
      어노테이터 수,
      LLM 심사,
      블라인드 평가,
      인간 평가,
      라벨러,
      사람 평가 설계,
      사람 평가로,
      사람 평가 검증
    ]
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing (the human-evaluation doc) @5feb54a (MIT, (c) 2025 Nous Research). Rewritten for Aster; ML sections are Aster's own. -->

# Human evaluation and judge validation

`node H/cli.mjs` is the research harness (`H` is the parent folder of the path that `aster research harness-path` prints). An agent judge is an instrument to be measured against people.

## Why

Typical failures: an LLM-judge score reported as human evaluation, one rater and no agreement figure, model names visible in an A/B task, and a judged metric used before the judge was checked against people.

## Do

1. Use people for open-ended generation quality, factuality of generated text, preference between systems, nuanced safety, and agent task completion. Labelled classification, loss and tests-based code need none.
2. Default format: pairwise A/B (least scale bias). Likert only with the full distribution and agreement; binary for yes/no.
3. Sample size, pairwise: non-tie items n = (1.96 * 0.5 + 0.84 * sqrt(p(1-p)))^2 / (p - 0.5)^2 for true win rate p: 194 at 0.60, 85 at 0.65, 47 at 0.70. Divide by (1 - tie rate) for the total. Items are the unit; three raters per item add reliability, not items. Floors: 100 items x 3 raters (pairwise, Likert), 50 sets (ranking), 200 items x 2 raters (error annotation). Win-rate interval: Wilson over items.
4. Write instructions: each dimension defined, each scale point with at least 2 examples, edge cases, the tie rule. Pilot 20 to 30 items with 3 to 5 raters, compute agreement, revise below kappa 0.4, repeat. Keep sessions to 45 minutes.
5. Randomise A/B side and item order per rater; hide model and Run names; control or analyse length.
6. Attention checks: 10 to 15% of items with an unambiguous answer (instructed response, obviously bad output, gold item). Exclude raters who fail two or more; report how many. Watch for straight-lining and rating times under a third of the median.
7. Agreement metric:

   - **Cohen's kappa**: 2 raters, categorical.
   - **Fleiss' kappa**: 3+ raters, all rate all items, categorical.
   - **Krippendorff's alpha**: any number of raters, missing ratings, ordinal; the default.
   - **Gwet's AC1**: one label dominates (skewed prevalence).
   - **ICC**: continuous ratings.

   kappa = (p_o - p_e) / (1 - p_e), p_e = sum over labels of the two raters' shares multiplied. AC1 has the same form with p_e = sum of pi_k (1 - pi_k) / (K - 1), pi_k the mean share of label k. Two raters who both say "good" 95% of the time and agree on 90% of items get kappa -0.05 but AC1 0.89, so kappa alone misleads on skewed labels. Report one chance-corrected figure and raw agreement. Reading: 0.8 and above reliable, 0.67 to 0.8 acceptable for tentative conclusions, 0.4 to 0.67 borderline, below 0.4 revise and redo.

8. People rate in Aster; its Blind switch hides Run names and swaps sides for about half the samples, and their rating is stored `--by user` (you never record one). Verdicts: `good|bad|unsure` for one output; `a|b|tie` from the `--run` side for A/B, where `--blind` marks a blind rating. A sample id must be in each Run's `outputs.jsonl`. Read results with `node H/cli.mjs rate list --experiment <slug>` and `rate summary --experiment <slug> --run <ref> [--against <ref>]`: wins, ties, losses with n by user and agent, user-agent agreement (a raw rate on shared samples, not chance-corrected) and judge setups; `judgeMixed` means more than one.
9. Agent judge: `node H/cli.mjs rate add --experiment <slug> --sample <id> --run <A> --against <B> --verdict a|b|tie --rubric <project path> --by agent --judge-model <model id> [--judge-provider <name>]`; the harness hashes `--rubric`. An agent never records `--by user` and never replaces a person's rating. Randomise which output is shown first, judge, then map the verdict back to `a|b` from `--run`'s side; add `--blind` only if the judge never saw which Run made an output. Use one judge setup per comparison.
10. Validate the judge before the main results. People rate a random subset of 50 or more samples (at 80% agreement and n = 50 the 95% interval is about +/- 11 points); the agent rates the same samples with the same rubric; compute kappa or alpha between the agent and the people's majority beside `rate summary`'s raw rate. Below 0.67, revise the rubric or drop the judge. Report "agent-judged (model, rubric hash), validated on N person ratings (kappa = ...)".
11. Analyse. Pairwise: win rate with a Wilson interval and an exact sign test excluding ties; state the tie count. Likert: paired Wilcoxon signed-rank with the distributions. More than ten comparisons: Holm. Save a table with `analysis add --kind table`.
12. Report rater count and recruitment, items, dimension definitions, scale, agreement (metric and raw), attention-check exclusions, blinding, and pay (at least the local minimum wage). User studies usually need ethics approval; rating text quality usually does not.

## Don't

- Don't present agent ratings as human evaluation or mix judge setups in one comparison.
- Don't let a rater see which system produced an output.
- Don't use a judged metric in a result before the validation subset is rated.
- Don't read high agreement as correctness.

## Checklist

- [ ] Item count justified by the minimum win rate that matters; tie rate planned
- [ ] Pilot agreement computed; instructions revised if kappa under 0.4
- [ ] Attention checks 10 to 15%; exclusions counted
- [ ] One chance-corrected metric plus raw agreement chosen to fit the labels
- [ ] Judge rated a person-rated subset of 50 or more; agreement 0.67 or above
- [ ] Every agent rating has `--judge-model`; none is `--by user`

## Recovery

- Agreement below 0.4: revise definitions and examples, pilot again; do not average noise.
- Judge agreement below 0.67: change the rubric or use people for this metric.
- `rate add` refuses a sample: it is not in that Run's `outputs.jsonl`; use an id that file lists.
- Stop and ask the person when raters must be recruited or paid, when the rubric is undefined, or when they ask for agent ratings to be recorded as theirs.
