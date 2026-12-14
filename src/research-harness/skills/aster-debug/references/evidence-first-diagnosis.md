---
summary: Reproduce first, then hypotheses on different axes, cheapest probe, one change per rerun; for flaky or unclear failures.
when: A failure has no matching narrower reference, fails some of the time, or an earlier fix did not hold.
triggers:
  commands: ['(?:cli\.mjs|aster research)\s+state\s+note\b.*assumptions']
  prompt:
    [
      flaky,
      fails sometimes,
      one run in five,
      works on my machine,
      root cause,
      why is it failing,
      intermittent failure,
      reproduce the bug,
      hit rate,
      unverified,
      tried three,
      different fixes,
      where do i go from here,
      fails inside the sbatch,
      works on the login node,
      metric is still wrong
    ]
  ko: [원인을 모르겠어, 가끔만 실패, 재현이 안 돼, 디버깅, 근본 원인]
---

<!-- Adapted for Aster from fcakyon/labrat debug @d83dd28b (MIT, (c) 2026 Fatih Cagatay Akyon); rlaope/oh-my-hermes agent-skills/omh-app-debugging and hypothesis-and-race-method @2ab733f (MIT, (c) 2026 oh-my-hermes contributors; chain: mattpocock/skills, MIT, (c) 2026 Matt Pocock); NousResearch/hermes-agent systematic-debugging @5feb54a (MIT, (c) 2025 Nous Research; chain: obra/superpowers, MIT, (c) 2025 Jesse Vincent). Rewritten for Aster; ML sections are Aster's own. -->

# Evidence-first diagnosis

Default route for a failure no narrower reference covers, and for flaky ones. Order: a red command, hypotheses, the cheapest probe, one fix.

## Why

A cause asserted from plausibility sends a multi-hour rerun at the wrong target, and a "fix" that hides the symptom leaves the fault and deletes the reproduction.

## Do

1. State symptom and expectation apart from any theory. Quote the digest: `aster research log show --run <exp>/<run>` gives state, exit code, last metrics, error hit ids with line numbers, SLURM state.
2. Build one command that goes red on the exact symptom: a short Run on a subset (`run exec --name repro-<symptom>`), one batch replayed from a checkpoint, or a differential of two configs or commits. Make it fast, assert the symptom itself (`assert torch.isfinite(loss)`, not "did not crash"), and pin seeds unless the fault is intermittent.
3. Intermittent: measure the hit rate k/N first. A fix is shown at N >= ln(0.05)/ln(1-p): p=0.2 needs 14 clean runs, p=0.05 needs 59, p=0.02 needs 149. Raise p by shrinking (tiny model, 200 steps) before paying for full-scale reruns. Below that N say "unproven at 95%".
4. Minimise: drop one thing at a time (data subset, layers, config values); an element stays only if the symptom goes with it.
5. Write at least 3 hypotheses on different axes, each with the cheapest observation that would eliminate it:

- **Data order, shuffling**: Print the first 8 sample ids of epochs 0 and 1; same order means a missing `set_epoch` or `shuffle=False`.
- **Seeds**: The short repro under 3 seeds; hit rate per seed.
- **Train/eval mode**: Log `model.training` at the failing call; evaluate one batch twice.
- **Preprocessing, tokenizer**: Decode a train batch and an eval batch side by side; diff the two preprocessing configs.
- **Silent skips**: Samples seen per epoch vs dataset length; `rg -n 'except' <dataset code>`; `drop_last`; empty batches.
- **Code or environment**: The running code is not the code you read: print `module.__file__`, `git rev-parse HEAD`, library versions from inside the failing job; compare each Run's `code.patch`.
- **Scheduler vs login node**: Different CUDA module, `$HOME`, `CUDA_VISIBLE_DEVICES`, memory limit. Use `squeue -j <id>` and `sacct -j <id> --format=JobID,State,ExitCode,Elapsed,NodeList`; a login node has no usable `nvidia-smi`, so read the job's own output.

Pick the next probe by cost, then by how many hypotheses it eliminates; write each elimination down. 6. Change one variable per rerun. Each rerun is its own Run (`node H/cli.mjs run exec`, `H` being the parent folder of the path `aster research harness-path` prints), named for the hypothesis it tests. 7. Fix at the source. Success means the red command turns green at the same N. A symptom that stopped with no mechanism is an open fault on a new schedule. 8. Keep a reproduction note in the chat or in `aster research state note --section assumptions --text '...'` (a new note replaces the section, so rewrite all lines):

```
Command:     <exact command or Run name>
Observed:    <quoted line, digest line number>
Expected:    <correct output, and where that expectation comes from>
Hit rate:    <k>/<N>, <seconds> per run
Minimised:   <what left, what stayed>
Environment: <commit, host or job id, GPUs, library versions>
```

An unchecked belief is written `UNVERIFIED: <claim> — <basis>; check: <command>`.

## Don't

- Add a sleep, retry or `try/except` that makes a flake pass; record it as a symptom mask with the root cause still open.
- Accept a fallback that hides a failure (CPU instead of GPU, fp32 instead of bf16, a stale cache, a skipped batch) unless the person asked for it and the Run records it.
- Attempt a fourth fix. After three executed reruns of the same repro that still show the symptom (or show a moved one), list what all three shared (what owns the state, what the data is, which environment) with an observation that would refute each, and ask.
- Bisect with `git bisect run` without exit codes: 0 good, 125 skip, 128 and above abort, other codes bad.
- Leave probes in the tree: tag each as `[DBG-7f3a]` and finish with `rg -n 'DBG-7f3a'` returning nothing.

- **"It is probably the LR."**: A guess; a one-batch overfit takes minutes.
- **"One clean rerun, so it was a fluke."**: At p=0.2 a clean run happens 80% of the time.
- **"Works on the login node."**: Different environment; reproduce inside the job.
- **"The metric rose after my change."**: A delta below the seed spread is no result.

## Checklist

- [ ] A command goes red on the exact symptom, with hit rate k/N recorded.
- [ ] Three hypotheses on different axes, each with its eliminating observation.
- [ ] One variable per rerun, each a named Run.
- [ ] Fix verified by the same command at the same N; probe tags removed.
- [ ] Reproduction note written; beliefs marked UNVERIFIED.

## Recovery

- No reproduction: that is hypothesis one. Add tagged logging to the failing config and arm `aster research watch --run <exp>/<run> --on failed,nan,stall:30`, then end the turn.
- Every hypothesis eliminated: widen the axes; leave the cause unclaimed.
- Stop and ask the person when no command can reproduce within the authorised GPU budget, when the fix changes data, split, metric or precision of a published comparison, or after the third failed fix.
