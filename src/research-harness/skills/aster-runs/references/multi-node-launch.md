---
summary: 'Launch one distributed Run across nodes: sbatch skeleton, MASTER_ADDR, one run exec, per-rank failure triage'
when: a job uses more than one node, or a distributed launch fails with import, shape, NCCL or rendezvous errors
triggers:
  commands:
    [
      '(?:^|[;&|(\n])\s*(?:srun|torchrun|accelerate\s+launch|deepspeed)\b',
      'torch\.distributed\.run',
      '--nnodes'
    ]
  paths: ['**/*.sbatch', '**/launch*.sh']
  prompt:
    [
      multi-node,
      multinode,
      multiple nodes,
      two nodes,
      master_addr,
      master port,
      rendezvous,
      world size,
      nnodes,
      torchrun on slurm,
      srun torchrun,
      distributed training on slurm,
      2 nodes,
      nodes with,
      sbatch script for
    ]
  ko:
    [
      멀티노드,
      여러 노드,
      분산 학습 제출,
      마스터 주소,
      노드 두 개,
      두 노드,
      노드에서,
      분산 학습을 띄
    ]
---

<!-- Adapted for Aster from NVIDIA/Megatron-LM skills/mcore-run-on-slurm @4287861d (Apache-2.0, modified for Aster; the repo has no NOTICE file). Megatron and uv specifics removed. -->

# Multi-node launch

One distributed job is one Run: wrap the launcher once, give it the rendezvous address, and read every rank's output when it fails.

## Why

Starting independent single-node jobs, wrapping each node in its own `run exec`, or exporting a hardware-specific variable blindly gives several Runs for one job, ranks that never meet, or an assertion that appears only on some hardware.

## Do

1. **Prerequisites.** Code, data, checkpoints and logs are on a filesystem every node sees; node-local paths are invisible to peer ranks. Build the environment once on the shared filesystem before submitting; a missing environment is rebuilt inside every `srun`, costing minutes per job.
2. **Skeleton** (one task per node, one launcher group across all nodes):
   ```bash
   #!/bin/bash
   #SBATCH --nodes=2
   #SBATCH --ntasks-per-node=1
   #SBATCH --gpus-per-node=8
   #SBATCH --time=12:00:00
   #SBATCH --output=logs/%x-%j.out
   set -euo pipefail
   cd <project worktree on the shared filesystem>
   export MASTER_ADDR=$(scontrol show hostnames "$SLURM_JOB_NODELIST" | head -n1)
   export MASTER_PORT=${MASTER_PORT:-29500}
   export NNODES=$SLURM_NNODES GPUS_PER_NODE=8
   export WORLD_SIZE=$((NNODES * GPUS_PER_NODE))
   node H/cli.mjs run exec --experiment <slug> --name "<what varies>" -- \
     srun --ntasks=$NNODES --ntasks-per-node=1 bash -c \
     'python -m torch.distributed.run --nnodes=$NNODES --nproc-per-node=$GPUS_PER_NODE \
        --node-rank=$SLURM_NODEID --master-addr=$MASTER_ADDR --master-port=$MASTER_PORT train.py <args>'
   ```
   `H` is the harness folder on that host. `run exec` wraps `srun` once, so there is one Run whose `train.log` collects every rank's output; the variables reach the inner shell because `srun` passes the environment, and `bash -c` is single-quoted so each node expands its own `$SLURM_NODEID`.
3. **Submit through the budget:** `aster gpu submit --server <name> --project <p> --workdir <dir> --script <script> --gpus <total across nodes>`; the budget does not read `#SBATCH` lines. Then wait with a watch, not `squeue`.
4. **Rank rules.** `--nproc-per-node` equals the GPUs visible per node. `WORLD_SIZE = TP x DP x CP x PP` for model-parallel runs, and head counts divide TP. Print `ASTER_METRIC` lines from rank 0 only, or every step appears once per rank.
5. **Environment variables depend on hardware.** An example is `CUDA_DEVICE_MAX_CONNECTIONS`: some tensor- or context-parallel setups on older GPUs require it to be `1`, FSDP setups must not set it to `1`, and some newer GPUs do not need it. Set such a variable only when your framework's documentation for your hardware and mode names it; never export it by habit.
6. **Containers.** Inside an enroot, pyxis or singularity container the environment path must be visible from inside, and the image must provide the CUDA, NCCL and torch versions the code expects. The skeleton stays the same; add the scheduler's container flags to `srun`.
7. **Monitor by artifact.** Poll for the result file (final metrics JSON, final checkpoint) through a watch with `log:` or `metric:` conditions, not by `squeue` alone; useful output often appears before SLURM marks the job complete.

## Failure triage

Scan stderr of every rank, not only rank 0: `aster research log show --run <exp>/<run> --grep 'Traceback|Error|NCCL' --context 3`. The earliest non-NCCL traceback is usually the root cause; later NCCL timeouts on other ranks are downstream of the first crash.

- **OOM**: record rank, phase (forward, backward, optimizer), batch, sequence length, parallelism, peak memory before changing anything.
- **shape or divisibility error**: `WORLD_SIZE` equals the product of the parallel sizes; head counts divide TP.
- **import error**: wrong worktree, missing environment, stale `PYTHONPATH`; confirm the `cd`.
- **NCCL failure, no Python traceback**: allocation, port reachability, `MASTER_ADDR` resolves on every node, same command on every rank.

## Don't

- Do not start independent single-node jobs for one distributed run.
- Do not wrap each node in its own `run exec`.
- Do not write logs or checkpoints to node-local paths.
- Do not use bare `torchrun` where it resolves to an interpreter that cannot see the environment; use `python -m torch.distributed.run` from the environment's Python.

## Checklist

- [ ] One `run exec`, one launcher group, one Run.
- [ ] `MASTER_ADDR` and `MASTER_PORT` set before `srun`; node rank from `SLURM_NODEID`.
- [ ] Shared paths for code, data, logs, checkpoints.
- [ ] Metrics print from rank 0; `--gpus` is the total.

## Recovery

- Ranks never meet: print `MASTER_ADDR` and `SLURM_JOB_NODELIST` from every node; change `MASTER_PORT` if taken.
- Hang or timeout: the `aster-debug` skill covers distributed hangs.
- Stop and ask the person before changing the GPU count, the parallel layout, or a cluster-wide environment variable.
