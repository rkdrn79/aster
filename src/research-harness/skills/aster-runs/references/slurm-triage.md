---
summary: 'Triage a pending, failed or killed SLURM job: pending reasons, QOS and GRES limits, end states, GPU visibility'
when: a SLURM job sits pending, ended in a non-COMPLETED state, or its output is empty or wrong
triggers:
  commands: ['(?:^|[;&|(\n])\s*(?:squeue|sacct|scontrol\s+show|sinfo|sprio|seff)\b']
  paths: ['**/slurm-*.out', '**/slurm-*.err', '**/*.sbatch']
  prompt:
    [
      job is pending,
      stuck in pending,
      pending reason,
      why is my job pending,
      job was killed,
      out of memory killed,
      node fail,
      preempted,
      qos limit,
      gres,
      squeue,
      sacct,
      sbatch error,
      slurm job failed,
      slurm job pending,
      timed out in slurm,
      job timed out,
      time_limit,
      state timeout
    ]
  ko: [잡이 안 올라가, 대기열, 슬럼, 펜딩, 잡이 죽었, 타임아웃, 프리엠션, timeout으로]
---

<!-- Adapted for Aster from facts in yale-som-hpc/claude-code-marketplace plugins/hpc skills @0a8f62da (Unlicense, public domain; rewritten from the facts) and NVIDIA/Megatron-LM skills/mcore-run-on-slurm @4287861d (Apache-2.0, modified for Aster; the repo has no NOTICE file). GPU-specific parts are Aster's own. -->

# SLURM triage

Read the actual state and reason, match them below, apply the fix. Symptoms alone mislead: `squeue`, `sacct` and the job's own output almost always name the cause. On a SLURM login node `nvidia-smi` does not work (no GPU driver); use scheduler commands.

## Why

"The cluster is full" is the usual guess for a pending job and it is often wrong: a per-user QOS cap, a bad GRES request or a partition limit never clears by waiting. A killed job has four different causes (timeout, host-RAM OOM, node failure, preemption) that need four different fixes.

## Do

1. **State and reason:** `squeue --me -o "%i %P %T %r %M %l"`, then `scontrol show job <id>` (`Reason=`, `TRES=`, `StartTime=`). Start estimate: `squeue --start -j <id>`. Priority factors: `sprio -j <id>`.
2. **Pending reasons:**

   - **`Priority`.** Meaning: others rank ahead. Do: wait; a shorter `--time` can backfill sooner.
   - **`Resources`.** Meaning: the GPUs, CPUs or memory are in use. Do: `squeue --start -j <id>`; ask for less.
   - **`QOSMax...`, `QOSGrp...`, `AssocGrp...`, `AssocMax...` (GRES, jobs, CPUs).** Meaning: your account or QOS cap is reached, not the cluster. Do: `squeue --me`, `sacctmgr show qos format=Name,MaxTRESPerUser,MaxJobsPerUser,MaxWall`; wait for your own job or request fewer GPUs.
   - **`PartitionTimeLimit`, `PartitionNodeLimit`.** Meaning: the request exceeds the partition limit; it never runs. Do: `scontrol show partition <p>`; cancel, fix `--time` or `--nodes`, resubmit.
   - **`ReqNodeNotAvail` (UnavailableNodes).** Meaning: requested nodes are down, drained or reserved. Do: `sinfo -R`, `scontrol show reservation`; drop `--nodelist` or wait. A job you pinned (`NodeList=`) to a full node shows this or `Resources`: move it to an idle node, `scontrol update JobId=<id> NodeList=<node>`.
   - **`Dependency`, `DependencyNeverSatisfied`.** Meaning: waits on another job; "never" = that job failed. Do: cancel and resubmit the chain.
   - **`JobHeldUser`, `JobHeldAdmin`.** Meaning: held. Do: under Aster's budget the hold is Aster's: report it, do not release (`aster gpu status`).
   - **`BeginTime`.** Meaning: deferred start. Do: wait.

   At submit time, `Invalid generic resource (gres) specification` or `Requested node configuration is not available` means the GRES name, type or count does not exist: `sinfo -o "%P %G %D %c %m"` lists them per partition (`gpu:a100:2` versus `gpu:2`). A partition may give a GPU only when `--gres=gpu:N` is asked; without it the job runs CPU-only.

3. **End states:** `sacct -j <id> --format=JobID,State,ExitCode,Elapsed,Timelimit,MaxRSS,ReqMem,NodeList --units=G`. `ExitCode` is `code:signal`; `MaxRSS` is on the `.batch` and step rows.

   - **`TIMEOUT` (Elapsed near Timelimit).** Cause: hit `--time`. Fix: resumable chunks, `--signal=B:USR1@120`, a longer limit.
   - **`OUT_OF_MEMORY`.** Cause: host RAM over `--mem` (a CUDA OOM is `FAILED` with an `oom` digest hit). Fix: `--mem` at 1.5 to 2 times `MaxRSS`.
   - **`NODE_FAIL`.** Cause: the node died. Fix: resubmit with `--requeue`; `--exclude=<node>` if repeated.
   - **`PREEMPTED`, `REQUEUED`.** Cause: a higher-priority job took the nodes. Fix: resume from the last checkpoint (checkpoint-and-resume reference).
   - **`FAILED`.** Cause: the application exited non-zero. Fix: `aster research log show --run <exp>/<run>`.
   - **`CANCELLED by <uid>`.** Cause: you, an admin or Aster cancelled. Fix: check who; never assume a crash.

4. **Script and environment errors:** `bad interpreter` or `$'\r'` is CRLF line endings (`sed -i 's/\r$//' job.sh`, GNU sed; `sed -i '' ...` on macOS). `ModuleNotFoundError` in a job is the wrong interpreter: launch with `srun <env>/bin/python`, sync the environment on the login node. A `forkserver` start method hangs under `srun` at 0% CPU: use `spawn` (CUDA) or `fork`. `seff` shows CPU 0% for jobs under a minute: ignore it. Heavy work on the login node is slow for everyone: put it in `sbatch`/`srun`.
5. **GPU visibility:** inside the job, `echo $CUDA_VISIBLE_DEVICES; python -c "import torch;print(torch.cuda.device_count())"`. With `--ntasks-per-node=4`, each task sees every job GPU unless `--gpus-per-task=1`. If `torch.cuda.is_available()` is false inside an allocation, stop and fix that before the full job.
6. **Shared and local storage:** write logs and checkpoints to the shared filesystem; node-local scratch disappears at job exit. Copy datasets to node-local scratch at job start when the shared filesystem is slow.
7. **NCCL timeouts** on several ranks are usually symptoms: scan every rank's stderr; the earliest non-NCCL traceback is the cause (`aster-debug` covers hangs in depth).

## Don't

- Do not resubmit a pending job to "fix" it before reading its reason.
- Do not `scancel` jobs you did not submit, and do not release held jobs.
- Do not conclude OOM from a killed job without `sacct` State.
- Do not raise `--mem` and `--time` to maximum by habit; it lengthens the queue.

## Checklist

- [ ] The reason or State was read from `squeue` or `sacct`, not guessed.
- [ ] The job's `.out`/`.err` was read to the end through `log show`, and the last traceback found.
- [ ] The fix names the limit it changes (time, mem, gres, partition).

## Recovery

- Nothing matches: `scontrol show job <id>`, then `sacct` as above, then a 5-minute interactive allocation (`srun --gres=gpu:1 -t 00:30:00 --pty bash`) to reproduce small; exit it when done.
- Stop and ask the person when the fix needs another partition, account or QOS, a changed GPU budget, or cancelling someone else's job.
