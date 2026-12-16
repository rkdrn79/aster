---
summary: Submit SLURM jobs under the project's GPU budget with aster gpu status and submit, and tie each job to its Run
when: you are about to submit or check a GPU job on an SSH host listed in Aster Compute
triggers:
  commands:
    [
      '\baster\s+gpu\s+(?:status|submit)\b',
      '(?:^|[;&|(\n])\s*(?:sbatch|scancel|scontrol\s+(?:release|update))\b'
    ]
  paths: ['**/*.sbatch', '**/slurm/*.sh']
  prompt:
    [
      gpu budget,
      submit to slurm,
      gpu submit,
      gpu status,
      which gpus are free,
      free gpus,
      partition,
      held job,
      aster gpu,
      gpus are left,
      left in my budget,
      link this sbatch,
      sbatch job to the
    ]
  ko: [GPU 예산, 슬럼에 제출, 잡 제출, 빈 GPU, 파티션, 홀드된 잡]
---

<!-- Moved from the retired aster-gpu skill (Aster's own text); no external source. -->

# GPU jobs under the user's budget

The person sets GPU limits per SSH host in Aster > Compute: their max GPUs on the host, and per project a cap and a priority (high, normal, low). Aster holds jobs that would pass a limit (`sbatch --hold`) and releases them by priority and then age as GPUs free up. SLURM stays the scheduler; Aster decides only when its own held jobs may enter the queue.

## Why

Direct `sbatch` calls still count toward the person's total and can starve their other projects. Jobs submitted through `gpu submit` carry their project, wait held instead of oversubscribing the share, and tie to a Run so the outcome is recorded.

## Do

1. **Check the budget and what is held:** `aster gpu status --json` (or `--server my-cluster`). `availableGpus` is the room left in the budget now; `heldJobs` lists jobs waiting for it. A host missing from the output has no limits: ask the person before submitting there.
2. **Pick the project** the work belongs to. `--project` must be one named for that server; if it is missing, ask the person to set its limits in Aster > Compute rather than inventing one.
3. **Ask for a verdict without creating a job:**
   ```bash
   aster gpu submit --server my-cluster --project my-paper --workdir /scratch/me/my-paper \
     --script scripts/train.sbatch --gpus 2 --partition a6000 --time 1-00:00:00 --dry-run
   ```
   `--dry-run` returns the scheduler's start estimate and the budget verdict.
4. **Submit** by dropping `--dry-run`. Always pass `--gpus` (the budget does not read `#SBATCH` lines; for several nodes, the total across nodes). Not sure how many the model needs? `aster gpu fit --mode train --model <preset> --vram <the partition's GPU> --gpus <n> --batch <n> --seq <n>` gives GiB per GPU and the GPUs needed; a plan it calls `oom_likely` should not be submitted as is.
   ```bash
   aster gpu submit --server gpu-cluster --project my-paper --workdir /home/me/my-paper \
     --run 'node H/cli.mjs run exec --experiment lora -- python train.py --config configs/lora.yaml' --gpus 1 --time 4:00:00 --name lora-r16
   ```
   Use `--script <path>` (relative to `--workdir`) or `--run "<command>"`, exactly one. Optional: `--partition`, `--cpus`, `--mem 64G`, `--time`, `--name`. Put the `run exec` line inside the job when the filesystem holds the project; `H` there is the harness path on that host.
5. **Read the reply.** It says whether the job started queueing or was held, and why. A held job is not an error: report its id and reason; do not resubmit or release it. Exit 1 with "Not submitted" means nothing reached the cluster: fix the argument it names and retry.
6. **Tie the job to its Run** when it is one attempt of a Run that already exists on the host (`new-run` registers it; the command refuses a Run without `run.json`, and submits nothing):
   ```bash
   aster gpu submit --server my-cluster --project my-paper --workdir /scratch/me/my-paper \
     --script scripts/train.sbatch --gpus 2 --link-run lora-r16/seed-42
   ```
   The Run must be under `--run-project` (default `--workdir`). The job's stdout and stderr go to the Run's `train.log` (this overrides `#SBATCH --output`) and its comment names the Run. `run.json` gets a `job` block (SLURM id, state, reason) and `execution` with `source: aster-slurm`; Aster reads `sacct` about once a minute, including after a restart, and records how the job ended: completed, failed with its exit code, cancelled, timeout, out of memory or node failure. A launcher that recorded the exit itself keeps its `execution`.
7. **Then wait:** a real submission prints the watch to run next (`aster research watch --job <id> --on exit`); create it and end your turn.

## Don't

- Do not call `sbatch`, `scontrol release` or `scancel` directly for work in a project that has GPU limits.
- Do not cancel the user's jobs; for a held job that should go away, ask the person (Aster > Compute has a Cancel action).
- Do not request more GPUs than the code uses: one GPU first, more only when the code is multi-GPU.
- Do not poll a running job in a loop.

## Pinning jobs to a node yourself

Where no budget applies and you hold jobs and pin them to a node to cap your own GPU use:

- Count that node's free GPUs and memory across all users (`scontrol show node <node>`: `CfgTRES` minus `AllocTRES`), not only your own jobs.
- After releasing, read the pending reasons once: `squeue --me -o "%i %T %r %N"`. `ReqNodeNotAvail` or `Resources` on a full node while another node is idle means move the job: `scontrol update JobId=<id> NodeList=<idle node>`.
- A release script that has finished never rebalances; nothing moves the jobs but you. Seen: 6 jobs pinned to a full node while the other node had 7 idle GPUs.

## Checklist

- [ ] `gpu status` was read; `availableGpus` and `heldJobs` noted.
- [ ] `--dry-run` verdict seen; `--gpus` matches the real use.
- [ ] The Run is linked (`--link-run`) or the job calls `run exec` itself.
- [ ] A watch was created from the printed command.

## Recovery

- Held: report id and reason, create the watch, end the turn.
- Project or host not listed: stop and ask the person to add limits in Aster > Compute.
- `--link-run` refuses: register the Run first with `new-run`, then submit again.
- Stop and ask the person before submitting on a host with no limits, before raising `--gpus` past `availableGpus`, and before any cancel.
