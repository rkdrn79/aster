---
summary: Seeds as units, paired and Welch comparisons, intervals, detectable effect, multiplicity, wording a null result.
when: You compare two methods, Runs or sweeps, or are about to write significant, better, equivalent or no difference.
triggers:
  prompt:
    [
      is the difference significant,
      confidence interval,
      p-value,
      paired bootstrap,
      mcnemar,
      welch t-test,
      effect size,
      statistical power,
      multiple comparisons,
      is a beats b real,
      is that real,
      hyperparameter settings,
      p=0.0
    ]
  ko: [유의성 검정, 신뢰구간, 통계적으로 유의, 효과 크기, 다중 비교, 두 모델 차이]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-data-analysis @2ab733f (MIT, (c) 2026 oh-my-hermes contributors); NousResearch/hermes-agent optional-skills/research/research-paper-writing (the experiment-patterns doc) @5feb54a (MIT, (c) 2025 Nous Research); K-Dense-AI/claude-scientific-skills statistical-analysis and statistical-power @06ce43d0 (MIT, (c) 2025 K-Dense Inc.). Rewritten for ML; formulas re-derived; ML sections are Aster's own. -->

# Statistics and significance for ML results

Every comparison gets n, an effect size and an interval, computed over the right unit. s below is a standard deviation with ddof=1.

## Why

A 10,000-example test makes a 0.2-point gap "significant" while the same method moves 1.0 point between seeds. Test examples are not independent retrainings. Other failures: "no significant difference" read as "equal", a best-of-10 seed reported as the method's score, and one winner picked from 40 cells.

## Do

1. Pick the unit by the claim.

   - **Method A beats B (a retrain would repeat it).** Unit: seeds, splits, or whole sweeps. Method: paired over a shared seed list, else Welch.
   - **This checkpoint beats that one on this test set.** Unit: test examples. Method: paired bootstrap; McNemar for right/wrong.
   - **k successes in n trials.** Unit: trials. Method: Wilson or Clopper-Pearson interval.

   A per-example interval says nothing about retraining variance; say which one you computed.

2. Report the raw difference in metric units with a 95% interval and n per arm. Add a standardised effect only to compare across metrics: d = difference / pooled s; paired d_z = mean(diff) / s of diffs; proportions Cohen's h = 2 asin(sqrt(p1)) - 2 asin(sqrt(p2)).
3. Welch by default. SE = sqrt(s1^2/n1 + s2^2/n2); df = SE^4 / [(s1^2/n1)^2/(n1-1) + (s2^2/n2)^2/(n2-1)]; interval = difference +/- t(df, 0.975) * SE. Use pooled Student only with a stated reason. Two-sided 97.5% t values: df 2: 4.30, df 4: 2.78, df 8: 2.31, df 18: 2.10.
4. Paired (same seed list per arm, or same examples): d_i = a_i - b_i, interval = mean(d) +/- t(n-1, 0.975) * s_d / sqrt(n).
   - Paired bootstrap over examples: draw example indices with replacement, the same indices for both systems, recompute the difference, repeat 10,000 times, take the 2.5th and 97.5th percentiles.
   - McNemar: b = A right and B wrong, c = B right and A wrong. Exact p = 2 * P(Binomial(b+c, 0.5) <= min(b, c)) when b+c < 25; otherwise chi2 = (|b-c| - 1)^2 / (b+c), 1 df. Report b, c and (b-c)/N.
   - Bootstrap over seeds is unreliable below about 8 seeds; use the t-interval and print every value.
5. There is no universal n = 30 rule, and a normality test that does not reject does not show normality. With n <= 5, print the raw per-seed values beside the interval.
6. Success rates at small n: Wilson with z = 1.96: centre = (k + z^2/2)/(n + z^2), half-width = z * sqrt(n p(1-p) + z^2/4)/(n + z^2); 7 of 10 gives 0.40 to 0.89. Clopper-Pearson (Beta quantiles) is the exact, conservative choice. Zero successes in n trials: the 95% upper bound is about 3/n.
7. Never report observed power. Give the minimum detectable effect at the achieved n (80% power, 5% two-sided, unpaired, equal n): about 3.1 s at 3 seeds per arm, 2.0 s at 5, 1.3 s at 10. Paired: use s_d in place of s * sqrt(2). Write: "5 seeds per arm could detect about 2.0 points; the observed 0.8 is below that."
8. Multiplicity. State the family and its size m. About ten or fewer planned comparisons: report each interval and m. More than ten, or any sweep you scanned for winners: Holm for confirmatory claims (sort p ascending, reject p(i) <= 0.05/(m-i+1) in order, stop at the first miss) or Benjamini-Hochberg for exploratory screens (largest i with p(i) <= 0.05 i/m, reject all up to it). Report adjusted values.
9. Best-of-k needs fresh seeds. The best of k draws sits above the true mean by about 0.85 s at k = 3, 1.16 s at 5, 1.54 s at 10. Choose on tuning seeds, report on seeds not used for choosing.
10. Wording a null result: "Not distinguishable from noise: difference 0.3 (95% CI -0.9 to 1.5, 5 seeds per arm); differences from -0.9 to 1.5 are not excluded." Equivalence needs a margin fixed before looking (the smallest difference that matters): call two methods equivalent only if the 90% interval of the difference lies inside the margin. Without a margin, do not write equivalent, the same, or no effect.
11. If you chose the test, metric or slice after seeing the data, say so in the sentence ("exploratory: chosen after inspecting the Runs").
12. Record it: `node H/cli.mjs analysis add --experiment <slug> --kind table ...` with the file holding n, difference, interval and method; each printed number then gets `claim add`.

## Don't

- Don't report p alone, or a one-sided test to rescue a miss.
- Don't drop a seed or an outlier to cross p < 0.05.
- Don't use per-example p-values to claim a method beats another across retrains.
- Don't compute power from the observed effect.
- Don't state a spread from 2 seeds; the true std can be 0.45 to 32 times the observed one.

## Checklist

- [ ] Unit named; n per arm stated
- [ ] Difference in metric units with 95% interval and method named (Welch, paired, bootstrap, McNemar, Wilson)
- [ ] Minimum detectable effect given for a null result
- [ ] Family size m stated; correction named when m > 10
- [ ] Selection (best-of-k, tuned on val) separated from the reported seeds
- [ ] Post-hoc choices labelled exploratory

## Recovery

- Interval includes 0: write the null wording above and say what n would resolve it using the seed-variance formula; do not rank.
- Arms use different seed lists: use Welch, say it is unpaired.
- Bootstrap and t-interval disagree at n < 8: report the t-interval.
- Stop and ask the person when the claim needs equivalence (no margin given), when the selection split is also the reporting split, or when seeds are shared with tuning.
