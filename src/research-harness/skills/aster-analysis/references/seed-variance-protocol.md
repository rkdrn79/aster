---
summary: How many seeds, how to run and name them, how to report the spread, and what to do with disagreeing or diverged seeds.
when: You plan or finish repeated Runs of one config, set min-seeds, or compare methods that each ran a few seeds.
triggers:
  commands: ['brief set .*--min-seeds', 'check --experiment']
  prompt:
    [
      how many seeds,
      seed variance,
      run more seeds,
      multiple seeds,
      seed std,
      min-seeds,
      diverged seed,
      seeds disagree,
      tuning seeds,
      drop a seed,
      drop it and report,
      other four
    ]
  ko: [시드 몇 개, 시드 분산, 시드별 결과, 시드가 갈려, 부호가 갈려, 시드마다, 시드 3개]
---

<!-- Original Aster text. -->

# Seed variance protocol

Seeds are the repeat unit for "would a retrain reproduce this". `node H/cli.mjs` is the research harness (`H` is the parent folder of the path that `aster research harness-path` prints).

## Why

One seed rarely separates two methods that differ by under a seed std. With 3 seeds the std itself is uncertain by a factor of about 0.5 to 6, so a spread from 2 or 3 runs can mislead both ways. `check` counts seeds; it does not test the delta.

## Do

1. Choose n per arm. Floor: 3 on every main-table cell. When the expected gain is within about 1 seed std, plan 5 or more. Label anything with fewer as single-seed.
   - Unpaired, 80% power, 5% two-sided: n = 2 (z_a + z_b)^2 s^2 / d^2 + 1 = 15.7 s^2 / d^2 + 1 (z_a = 1.96, z_b = 0.84), where s is the pilot seed std and d the smallest gain that would change a decision (not the gain you hope for). Example: s = 0.5, d = 1.0 gives 5; d = 0.5 gives 17.
   - Paired on a shared seed list: n = 7.84 s_d^2 / d^2 + 2, with s_d^2 = 2 s^2 (1 - rho), rho the correlation of same-seed scores between arms. Paired n is about unpaired n times (1 - rho); rho near 0 saves nothing.
   - A pilot std from k seeds is noisy: inflate it by about 2 for k = 3 and 1.5 for k = 5.
   - At the achieved n per arm (unpaired) the minimum detectable gain is about 3.1 s (3 seeds), 2.0 s (5), 1.3 s (10). Five seeds do not resolve a 1 s gain; say so or change the claim.
2. A seed controls init, data order, augmentation, dropout and any sampling RNG you set. Keep the data split fixed unless the repeat unit is split plus seed; then say so. A same-seed repeat may still differ on GPU; for that, see `aster-debug`.
3. Seed hygiene: tuning seeds and reporting seeds are different lists (tune on 0-2, report on 42-46). Use one shared list for all arms. Put the seed in the config under a key named `seed` (the script reads that file, so the two cannot disagree) and in the Run name (`--name "C seed 42"`), never in a metric's `split` (`check` flags `run.seed-split`).
4. Launch each seed as a new Run:

   ```bash
   node H/cli.mjs brief set --experiment <slug> --min-seeds 5
   node H/cli.mjs run exec --preflight --experiment <slug> --name "C seed 42" --config configs/c-seed42.json --metric-def acc:maximize -- python train.py --config configs/c-seed42.json
   node H/cli.mjs organize --experiment <slug> && node H/cli.mjs check --experiment <slug>
   ```

   `check` groups Runs whose config.json is equal apart from any key named `seed`, ignores failed and cancelled Runs, and warns `stats.too-few-seeds` for a group smaller than `--min-seeds`. Identical reruns count as seeds too. A Run without a config.json is skipped, so pass `--config` or the check stays silent. Waiting for the jobs is covered in `aster-runs`.

5. Report per arm: n, mean, s (ddof=1), the 95% interval mean +/- t(n-1, 0.975) s / sqrt(n) (half-width 2.48 s at n = 3, 1.24 s at 5, 0.72 s at 10), and every per-seed value. The bootstrap is unreliable below about 8 seeds. With 2 seeds print both values and no std.
6. Compare on the shared seed list: d_i = A_i - B_i, mean and t-interval of d, and the count of seeds with A above B. A sign test needs at least 6 pairs (the smallest two-sided p at 5 pairs is 0.0625).
7. Rule: a delta below the spread is no result. If |mean difference| is below the larger arm's s, write "no result at n seeds" and do not rank. Above it, the interval of the difference must also exclude 0.
8. Seeds that disagree in sign: report "A above B in 3 of 5 seeds; mean difference 0.2 (95% CI -1.1 to 1.5)", treat it as no result, and add seeds before explaining it.
9. Failed or diverged seeds are reported, never dropped. A killed, preempted or out-of-memory attempt: rerun the same seed and name; Aster numbers repeats as attempts and marks the failed one superseded. A divergence (NaN, loss explosion) is a result of that seed: keep the Run, report "k of n seeds diverged", give the mean over all seeds with the failure counted, and the converged-only mean with its n beside it. Do not swap in a new seed. Find the cause with `aster-debug`.
10. Record: `analysis add --kind table` for the per-seed csv (run, seed, state, metric). The harness reads one value per evidence item and has no aggregate, so make the mean its own Run: a script reads each seed's `metrics.jsonl` and prints one `ASTER_METRIC` line with `acc_mean` and `acc_std`; launch it through `run exec --name "C mean of 5 seeds"`, then `claim add --run <slug>/<that run> --metric acc_mean --split test`, and `claim add-evidence --id <claim> --supporting` for each seed Run. A per-seed number printed in the paper gets its own `claim add`.

## Don't

- Don't report a std from 2 seeds as spread.
- Don't tune and report on the same seeds, or give arms different seed lists and call it paired.
- Don't put a seed into `split`.
- Don't drop a diverged or failed seed, or present the best seed as the method.
- Don't read a passing `check` as a result: it counts Runs only.

## Checklist

- [ ] Seed lists written down: tuning and reporting disjoint, one list for all arms
- [ ] `--min-seeds` set; `check` shows no `stats.too-few-seeds` and no `run.seed-split`
- [ ] Per arm: n, mean, s (ddof=1), interval, all seed values
- [ ] Paired difference with interval and the seed count where A is above B
- [ ] Every failed or diverged seed listed with its state
- [ ] Per-seed table recorded with `analysis add`; mean backed by a claim

## Recovery

- Too few seeds for the target gain: report the achieved minimum detectable gain and label the claim; do not launch more without the person's budget.
- Config differs between seeds beyond `seed`: `check` puts them in separate groups; fix the config or compare them as different arms.
- A seed is still running: report the others with that seed marked running; wait as `aster-runs` says.
- Stop and ask the person when the smallest gain that matters is unknown, when seeds were shared with tuning, or when a divergence needs a different claim.
