---
summary: Checks for train/test overlap, tuning on test, fit-on-all-data, group or time leakage, contamination, with controls.
when: A score looks too good, the val/test gap is odd, or splits, preprocessing or checkpoint selection need an audit.
triggers:
  commands: ['(?:cli\.mjs|aster research)\s+quality\s+add\b.*--layer\s+integrity']
  paths: ['**/split*.py', '**/splits/**', '**/prepare*.py']
  prompt:
    [
      data leakage,
      test set leak,
      val accuracy too good,
      train test overlap,
      near duplicates,
      benchmark contamination,
      early stopping on test,
      shuffled label control,
      group split,
      fit on all data,
      test ids,
      train split,
      split leaking,
      is the split,
      original paper reports,
      checkpoint by test,
      by test accuracy
    ]
  ko:
    [데이터 누수, 테스트셋 유출, 검증 점수가 너무 좋아, 스플릿 오염, 중복 샘플, 전체 데이터로, 누수]
---

<!-- Original Aster text. -->

# Eval leakage and splits

Find ways the evaluated number could have been seen by the model or the tuner before the test. Report what the checks show; the person decides what the result means.

## Why

A leaked split gives a number that looks like a win and does not survive a fresh test set. Most leaks are invisible in the loss curve and visible only to a control built to expose them.

## Do

Run each check as a Run (`node H/cli.mjs run exec --experiment <slug> --name leak-<check> -- python <script>`; `H` is the parent folder of the path `aster research harness-path` prints) so its printed counts land in `train.log` and can be cited as evidence.

- **Same item in train and test.** Check: Hash normalised content (`sha1(text.strip().lower())`, image bytes) and intersect: `len(set(h_train) & set(h_test))`. Suspicious: Any overlap above 0.
- **Near-duplicates.** Check: Share of test items with a 13-gram word match in train; or nearest-neighbour cosine above 0.95 on embeddings or MinHash. Suspicious: More than a few percent matching, or accuracy on matched items far above unmatched.
- **Group leakage (patient, user, document, speaker, scene, source URL).** Check: `assert not set(g_train) & set(g_test)` for each group key. Also check the seed or scene that generated synthetic data. Suspicious: Any shared group.
- **Time leakage.** Check: `train.t.max() < val.t.min() < test.t.min()`. Compare a random split with a forward-chaining split. Suspicious: Random split far above forward split.
- **Statistics fit on all data.** Check: `rg -n -e fit_transform -e '\.fit\(' -e SelectKBest -e train_new_from_iterator src/`, then follow which array each call receives. Normalisation, tokenizer vocab, PCA and feature selection fit on train only (inside each fold for CV). Suspicious: A fit call that runs before the split.
- **Label leak via features or names.** Check: Feature-only baseline: classify from the file path, id, length, timestamp or metadata alone. Suspicious: Clearly above chance, or one feature with AUC near 1.
- **Pipeline leak, any kind.** Check: Shuffled-label control: permute train labels, train, evaluate on real test labels. Suspicious: Anything above chance (1/K or the majority rate).
- **Too easy.** Check: Train-on-test ceiling: fit on the test set for the same budget. Suspicious: Reported score within about 1 point of the ceiling.
- **Tuning on test.** Check: `rg -c '"split": ?"test"' .aster/experiments/<slug>/runs/*/metrics.jsonl`: test logged per epoch, or more than one test evaluation per config. Suspicious: Test evaluated during search or early stopping.
- **Many trials on one eval set.** Check: Count configs tried against the same val or test set. Best of n noisy trials gains up to about sigma x sqrt(2 ln n) (heuristic bound), 2.8 sigma at n = 50. Suspicious: A gain below that bound can be selection noise.
- **Checkpoint picked on the report split.** Check: `claim add --select best` on the split it reports chooses the best step on that split; check which split the selection script reads. Suspicious: The selection reads the split the paper reports.
- **Val/test mixed up in code.** Check: Print `len` and an id hash per split next to each loader; look for `val_loader = DataLoader(test_ds)`. Suspicious: Equal hashes under different names.
- **Benchmark contamination.** Check: Original items vs paraphrases: much lower perplexity on the original; verbatim completion from the first half of an item; 13-gram overlap with the corpus if you have it. Suspicious: Memorised completions; accuracy drops sharply on paraphrases.

Other numbers that deserve a second look: test above val by more than the seed spread, near-100% train and test together, a score above the published best on the same benchmark, no generalisation gap at large scale.

What to say: the observed counts with file and line ("37 of 1,000 test ids occur in train, `scripts/overlap.py` output lines 40 to 44"), then what is inferred, then `Not checked:` (for example the pretraining corpus, which cannot be searched). Record it:

```
node H/cli.mjs quality add --experiment <slug> --check eval.split-leak --severity fail --layer integrity \
  --text "<what overlaps and how many>" --run <slug>/<run> --created-by agent \
  --evidence '{"kind":"log","run":"<slug>/<leak-run>","fromLine":40,"toLine":44}'
```

Sealed folders (`sealed`, `.sealed`, `.aster/evaluator`) are read-only: read ids and hashes, write nothing, and skip the train-on-test ceiling on them.

## Don't

- Re-split, drop overlapping test items, or change the metric so the number looks right; that changes the experiment, so propose a rerun and ask.
- Accept, dismiss or resolve your own finding, or declare the result invalid.
- Call a leak absent because one check was clean; name what each check cannot see.
- Present the train-on-test ceiling as a result; it is a diagnostic bound only.

## Checklist

- [ ] Id and content-hash overlap measured for every split pair.
- [ ] Group, time and fit-before-split checks done for this dataset.
- [ ] Shuffled-label control scored at chance, or the gap is reported.
- [ ] Test evaluations per config counted; selection split named.
- [ ] Findings added with log evidence; the conclusion left to the person.

## Recovery

- A check cannot run (no corpus, no group ids): say so under `Not checked:` and keep the finding at `warn`.
- A control is above chance: halve the pipeline (data only, then features, then model) to find where it enters before reporting a cause.
- Stop and ask the person before changing any split, dropping items from an eval set, or rerunning a published comparison on corrected data.
