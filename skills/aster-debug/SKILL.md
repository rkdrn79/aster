---
name: aster-debug
description: 'Finds the cause of broken training or research code from evidence: NaN, divergence, loss spikes, nondeterminism, hangs, OOM, eval leakage, slow steps. Use when a Run or research code misbehaves (학습이 터졌어, 발산, 디버깅). Not for launching or waiting on Runs (aster-runs) or plain error explanations.'
metadata:
  display-name: Aster debug
  short-description: Debug training and research code
---

# Debug training and research code

Follow `aster-core` too: `H` below is the harness folder it explains. Find a command that reproduces the symptom, read the Run digest, test a few hypotheses cheaply, change one thing per rerun, and verify with a new Run.

## Rules

- Reproduce the symptom with a command before theorising. A fix without a command that went red and then green is a guess.
- Read the digest and excerpts, never `cat` a log: `aster research log show --run <exp>/<run>`, then `--grep '<regex>' --context 3`.
- Change one variable per rerun and name the Run for what it tests (`smoke-lr0`, `bs8-ga4`).
- Launch every rerun through `node H/cli.mjs run exec`, and never edit a Run's records by hand. A rerun you decide on yourself under an approval policy is a `proposal add` (see `aster-core`).
- Never change the eval split, the metric or held-out data to make a number go away. Report a leak with `quality add --layer integrity`; the person decides what it means.
- Do not mask a failure with a sleep, retry, `try/except`, `nan_to_num` or a longer timeout. If a mask is needed for a test, label it as one.
- Stop and ask the person before killing a job or process, running `scancel`, deleting checkpoints, changing cluster-wide environment, or changing the data, splits, precision or effective batch of a Run in a published comparison.
- Keep observed apart from inferred. Write an unchecked belief as `UNVERIFIED: <claim> — <basis>; check: <command>`, and end reports with `Not checked:`.
- Never wait by polling: after launching a rerun, arm `aster research watch --run <exp>/<run> --on failed,nan,stall:30` and end the turn (`aster-runs` has the waiting rules).
- After three failed fixes on the same reproduction, stop fixing and name the assumption all three shared.

## Route

Open a reference as `references/<topic>.md` beside this file, or run `aster skills get aster-debug --reference <topic>`.

Pick by symptom:

| You see                                                           | Reference                         |
| ----------------------------------------------------------------- | --------------------------------- |
| `loss is nan`, loss spikes, loss flat, bad LR, fp16 skipped steps | `training-failure-tree`           |
| `CUDA out of memory`, exit 137, `OUT_OF_MEMORY`, memory grows     | `oom-and-memory`                  |
| `same seed, different result`                                     | `nondeterminism-first-divergence` |
| `all ranks stuck`, `NCCL timeout`, log silent on multi-GPU        | `distributed-hangs`               |
| `val acc too good`, a test score that is hard to believe          | `eval-leakage-and-splits`         |
| `slower than yesterday`, low GPU utilisation                      | `research-code-performance`       |
| anything else, or a flaky failure                                 | `evidence-first-diagnosis`        |

| Situation                                                                             | Reference                                       | When to read                                              |
| ------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------- |
| NaN or inf, divergence, plateau, AMP, LR, clipping, accumulation, eval mode, bad data | `references/training-failure-tree.md`           | Before the first rerun of a failing training Run          |
| Two runs with the same seed disagree; a layout change shifts results                  | `references/nondeterminism-first-divergence.md` | When the gap is not explained by data or seed differences |
| Ranks wait, NCCL or watchdog timeout, DDP, FSDP, DeepSpeed                            | `references/distributed-hangs.md`               | When more than one process is involved and the log stops  |
| Train/test overlap, tuning on test, contamination, split audit                        | `references/eval-leakage-and-splits.md`         | When a score looks too good or a split is in doubt        |
| CUDA or host OOM, memory growth, KV cache sizing                                      | `references/oom-and-memory.md`                  | Before shrinking a batch or precision                     |
| Slow steps, idle GPU, loader bottleneck, compile, profiling                           | `references/research-code-performance.md`       | Before editing code for speed                             |
| Unknown cause, flaky failure, a fix that did not hold                                 | `references/evidence-first-diagnosis.md`        | When no row above fits, or after a second failed fix      |

## Workflow

- [ ] Write the symptom in one sentence and name the target (`<exp>/<run>` or SLURM job id).
- [ ] `aster research log show --run <exp>/<run>`: note state, exit code, last metrics and each hit id with its line number (`nan`, `oom`, `cuda-error`, `killed`, `traceback`).
- [ ] `aster research log show --run <exp>/<run> --grep '<regex>' --context 3` for the first hit line; read nothing else of the log.
- [ ] Open the reference from the Route table.
- [ ] Make a command go red on the exact symptom, as a short Run: `node H/cli.mjs run exec --experiment <slug> --name repro-<symptom> -- <command>`. For a flaky fault, record the hit rate k/N.
- [ ] Write at least three hypotheses on different axes (data order, seeds, train/eval mode, preprocessing, silent skips, environment), each with the cheapest observation that eliminates it.
- [ ] Run the cheapest probe as its own Run; record what it ruled out.
- [ ] Fix the cause, rerun the same command as a new Run (same N for a flake), and compare with the failing Run.
- [ ] `aster research watch --run <exp>/<run> --on failed,nan,stall:30`, then end the turn.
- [ ] Leave a note: `aster research state note --section assumptions --text '<UNVERIFIED lines>'`; for a leak, `quality add --layer integrity` with evidence.
- [ ] Report what was observed, what is inferred, and `Not checked:`.

## Gotchas

- The digest `nan` id matches a bare `nan` or `inf` token; open the first hit line before treating it as the origin.
- The step where the loss visibly splits is not where the problem began; the gradient norm rises first, and bit-level divergence precedes both.
- On a SLURM login node `nvidia-smi` shows nothing useful and `PD` means the job is pending. Use `squeue -j <id>` and `sacct -j <id> --format=JobID,State,ExitCode,Elapsed,NodeList`, and the job's own output.
- `sacct` leaves `MaxRSS` blank on the parent row; read the `.batch` row. State `OUT_OF_MEMORY` is host RAM, not CUDA.
- An NCCL timeout is a symptom. The cause is the earliest non-NCCL traceback across all ranks' stderr.
- Smaller batch, bf16, a shorter sequence or a different optimizer changes the experiment: put it in the Run name and tell the person.
- A metric `split` names data (train, val, test), never a seed. Put seeds in the config and the Run name.
- `claim add --select best` on the split a paper reports picks the best step on that split, which is selection on test.
- One clean rerun does not clear a flake: at hit rate p the clean-run count must reach ln(0.05)/ln(1-p) (14 at p=0.2, 59 at p=0.05).
- A delta smaller than the seed spread is no result.
- Probe code left behind lands in the fix diff: tag probes `[DBG-<id>]` and finish with an `rg -n` for the tag.

## Good / bad

Good: "Digest: `nan` first hit at line 812, step 4,200. `--grep grad_norm` shows the norm up 40x from step 4,150. Hypotheses: a bad batch, the LR peak, fp16 overflow. Replaying step 4,200's batch alone from the step-4,000 checkpoint is finite, so a bad batch is out. Next Run `lr-half`, nothing else changed."

Bad: "It is probably the learning rate. I set it to 1e-5, wrapped the loss in `nan_to_num` and reran. It reached step 5,000, so it is fixed."

Good: "`UNVERIFIED: eval tokenises with lowercasing — seen in prepare.py line 40; check: rg -n lower src/data`."

Bad: "The tokenizer is probably mismatched" with no basis and no check.

## Recovery

- Digest missing or stale: `node H/cli.mjs run digest <exp>/<run>` rebuilds it; `run show <exp>/<run> --log-lines 50` shows the tail.
- No reproduction: that is hypothesis one. Add tagged logging to the failing config, arm a watch, and end the turn.
- Every hypothesis eliminated: widen the axes and leave the cause unclaimed.
- The job ran on an SSH host: run the log and harness commands there, in an Aster terminal on that host.
- Stop and ask the person when the next probe needs more GPU time than was authorised, when the fix touches data, splits, metric or precision of a published comparison, when a leak is found (the conclusion is theirs), or after the third failed fix.

## Do not use when

- Launching, waiting on, resuming or queueing Runs, or reading SLURM state without a failure: use `aster-runs`.
- Significance, seed variance, tables, or auditing claims and integrity before reporting: use `aster-analysis` or `aster-review`.
- Explaining an error message, or an obvious one-line code fix with no symptom to chase: answer directly.
