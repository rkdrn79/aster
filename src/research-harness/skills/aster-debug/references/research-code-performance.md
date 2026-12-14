---
summary: Measured speed work on training code. Baseline, loader vs GPU bound, profiler, compile, AMP, proof by revert.
when: Training or eval is slower than before or than expected, GPU utilisation is low, or a speed-up must be shown.
triggers:
  commands: ['torch\.profiler|TORCH_LOGS|OMP_NUM_THREADS|nvidia-smi\s+dmon']
  prompt:
    [
      slower than yesterday,
      training is slow,
      low gpu utilization,
      dataloader bottleneck,
      profile training,
      torch compile recompiles,
      throughput dropped,
      num_workers,
      samples per second,
      x slower,
      bottleneck,
      gpu utilization,
      dataloader workers,
      profile one,
      which ops dominate,
      recompile
    ]
  ko: [학습이 느려졌어, gpu 사용률이 낮아, 병목, 데이터로더가 느려, 처리량, 느려]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/ulw-perf @2ab733f (MIT, (c) 2026 oh-my-hermes contributors). Rewritten for Aster; ML sections are Aster's own. -->

# Research code performance

Speed work is a measurement problem first: baseline, one change, the same measurement, a delta larger than the noise.

## Why

"Slower than yesterday" is often a different node, filesystem load or input, not the code. A speed-up claimed from one run, or a restart that happened to help, leaves the cause unfound and the next regression unnoticed.

## Do

1. Baseline before any edit: the command, workload (model, batch, sequence, data), environment (GPU type, node, library versions, commit) and metric (samples/s, tokens/s, seconds per step, peak GiB). Run it at least 5 times, drop warm-up steps and compile time, and record the median and spread (min to max). Run every timing through `node H/cli.mjs run exec` (`H` is the parent folder of the path `aster research harness-path` prints) with names like `perf-base-1`, and print `ASTER_METRIC {"step":N,"split":"train","metrics":{"samples_per_s":...}}` so the Run records it.
2. "Slower than before": diff the two Runs first (`run.json` commit, host, argv; `code.patch`), then the node and GPU type (`sacct -j <id> --format=JobID,NodeList,Elapsed`), data location, and library versions. A different node or GPU type is not a regression.
3. Loader-bound or GPU-bound? Log per step `data_s` (time in `next(loader)`) and `step_s` (after `torch.cuda.synchronize()`). `data_s` above about 10% of `step_s` is loader-bound (heuristic). Inside the job (not on a login node), `nvidia-smi dmon -s u -c 20`: utilisation that drops to idle between steps means loader or sync stalls; steady high means GPU-bound.
4. Loader-bound levers, one per Run: `num_workers` (start near the allowed cores per GPU minus one; `len(os.sched_getaffinity(0))`), `pin_memory=True`, `prefetch_factor`, `persistent_workers=True`, pre-tokenised or sharded data instead of many small files. On a shared filesystem copy the data to node-local scratch (`$SLURM_TMPDIR` or `/tmp`) and time the read. Set `OMP_NUM_THREADS` so workers x threads does not exceed the allocated cores.
5. GPU-bound: profile 5 steps.

```python
from torch.profiler import profile, schedule, ProfilerActivity
with profile(activities=[ProfilerActivity.CPU, ProfilerActivity.CUDA],
             schedule=schedule(wait=1, warmup=1, active=3)) as prof:
    for _ in range(6):
        train_step()
        prof.step()
print(prof.key_averages().table(sort_by="cuda_time_total", row_limit=15))
```

A few matmul or attention kernels on top: compute-bound, expected. Thousands of tiny kernels: launch-bound (fuse, `torch.compile`, CUDA graphs). `cudaStreamSynchronize`, `aten::item` or device-to-host copies near the top: `.item()`, `.cpu()`, `print(loss)` or `if tensor:` in the loop force a sync; accumulate on the GPU and log every N steps. 6. Other levers, one per Run: bf16 autocast or TF32 (changes numerics); `cudnn.benchmark = True` for fixed-shape convolutions (breaks bit-reproducibility); `torch.compile` (first steps are compile time; check `TORCH_LOGS=recompiles,graph_breaks` for recompiles from changing shapes and for graph breaks); batch size (throughput rises, then flattens at a knee; a larger batch changes optimisation). 7. Judge against the spread. A delta smaller than the spread is no result. Regression budget: baseline x (1 + tol) for lower-is-better metrics (seconds per step, GiB), baseline x (1 - tol) for higher-is-better (samples/s), with tol at least the observed spread. 8. Prove the cause by revert-verify: revert the change and the metric returns to the baseline range; reapply and it improves again. Report baseline median (range, n), new median (range, n), the delta and the Run names.

## Don't

- Optimise code that no profile or timing points at.
- Compare timings across different nodes, GPU types, or with another job sharing the node.
- Count warm-up or compile steps in a steady-state number.
- Present a restart, cache flush or remount as the fix; find what was stale.
- Change several levers in one Run, or claim a speed-up from one run.

## Checklist

- [ ] Baseline Runs (5 or more) with median and spread recorded before any edit.
- [ ] `data_s` and `step_s` logged; bound type named.
- [ ] Each lever is its own named Run.
- [ ] Delta compared with the spread; budget stated with its tolerance.
- [ ] Revert-verify done, or the claim is marked unproven.

## Recovery

- Spread above about 20% (heuristic): the node or filesystem is shared and noisy; repeat at another time, or report the noise instead of a delta.
- The profile shows nothing dominant: the cost is outside the step (checkpointing, eval, logging); time those separately.
- A lever helps but changes numerics: report it as a different configuration.
- Stop and ask the person before a change that alters numerics, effective batch or published settings for speed, before requesting an exclusive node or more GPUs, and before copying large data to scratch if quota is unknown.
