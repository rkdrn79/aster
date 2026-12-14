---
summary: Checkpoint what resume needs, make jobs survive timeouts and preemption, and prove a resume matches an uninterrupted run
when: a job can be preempted or hit its time limit, you write a checkpoint or resume path, or a resumed run looks different
triggers:
  commands:
    [
      '--(?:resume|resume_from|resume-from|load_checkpoint)\b',
      '--requeue|--signal=|scontrol\s+requeue'
    ]
  paths: ['**/checkpoints/**', '**/*.ckpt', '**/*.pt', '**/*.safetensors']
  prompt:
    [
      resume from checkpoint,
      resume training,
      preempted,
      requeue,
      time limit,
      timeout,
      save every,
      resume matches,
      continue the run,
      restart from step,
      resume exactly,
      after a preemption,
      kink at the resume,
      resume step
    ]
  ko:
    [
      체크포인트,
      이어서 학습,
      재개,
      프리엠션,
      타임리밋,
      중단된 학습,
      재시작,
      체크포인트에서 이어,
      체크포인트 재개
    ]
---

<!-- Original Aster text. -->

# Checkpoint and resume

A resume is correct when the continued run is the run that would have happened without the interruption. Most resumes are only "the weights came back".

## Why

On shared clusters a job ends early by timeout, preemption or node failure. A resume that restores weights but not the optimizer, scheduler, RNG or data position gives a curve with a visible kink, a different final number and a result that differs from the uninterrupted baseline for reasons nobody recorded.

## Do

1. **Save the full state**, not only the model:
   - model weights, optimizer state, LR scheduler state, `GradScaler` state (fp16), EMA weights;
   - `global_step`, epoch and the position inside the epoch;
   - RNG states: Python `random`, `numpy`, `torch` CPU, `torch.cuda` for every device, and a DataLoader generator if you pass one;
   - the best-metric tracker and early-stopping counter;
   - config and code commit (`run exec` records the commit; also store the config in the checkpoint);
   - the parallel layout (world size, TP/PP/DP, FSDP or ZeRO sharding) when state is sharded: a sharded checkpoint resumes on the same layout unless the library reshards.
2. **Data position.** Set the sampler's epoch on resume (`sampler.set_epoch(epoch)` for `DistributedSampler`) and skip the batches already consumed in the epoch, or use a stateful dataloader. Without this a resumed run sees some samples twice and others never.
3. **Write safely.** Write to a temporary name on the shared filesystem, then rename; keep the last k checkpoints and a pointer to the newest complete one. A job killed mid-write must leave the previous checkpoint intact.
4. **Survive the limit.** In the batch script ask for a warning and requeue:
   ```bash
   #SBATCH --requeue
   #SBATCH --signal=B:USR1@120        # SIGUSR1 to the batch shell 120 s before the limit
   trap 'scontrol requeue $SLURM_JOB_ID' USR1
   srun <command that saves on SIGUSR1 or every N minutes> &
   wait
   ```
   The `&` and `wait` let the shell run the trap while the step runs. Also save on a fixed cadence (every 10 to 30 minutes of work), because preemption and node failure give no signal. Verify the signal reaches the training process with a short test job before relying on it.
5. **Make every restart a visible attempt.** Each requeue re-executes the script, so `run exec` creates a new Run; keep the same `--name` so Aster numbers the attempts, and print the resume step (`ASTER_METRIC` lines continue at the restored `step`, never restart at 0). A manual restart from a checkpoint is a new Run named for it (`<name> resume step <N>`), with the checkpoint path in the command.
6. **Prove the resume.** On a small config, train `2k` steps uninterrupted (Run A); train `k`, save, resume to `2k` (Run B). Compare the loss and metric at steps `k+1` to `2k`. With deterministic settings they match exactly; otherwise they match within the seed spread. A jump at step `k+1` means something was not restored.
7. **Record where checkpoints live:** large ones stay on disk; `run attach-artifact --run <ref> --file <ckpt> --mode reference` hashes without copying.

## Don't

- Do not resume with a different batch size, world size, LR schedule or precision and call it the same run; that is a new configuration.
- Do not load only `model.state_dict()` when the run used an optimizer or EMA.
- Do not delete the previous checkpoint before the new one is complete.
- Do not call a resumed run's final number the baseline's number without the equivalence check.

## Checklist

- [ ] A checkpoint holds model, optimizer, scheduler, scaler, RNG, counters and data position.
- [ ] Writes are atomic and the newest complete checkpoint is findable.
- [ ] The job requeues itself on the time limit; the signal was tested.
- [ ] The resume equivalence check passed on a small config, or the gap is recorded.
- [ ] Resumed steps continue the step counter in `metrics.jsonl`.

## Recovery

- Kink after resume: diff the first resumed batch and the LR at step `k+1` against Run A; the usual causes are a reset scheduler, missing optimizer state, a re-seeded sampler or a reset `GradScaler`.
- The checkpoint will not load (shape or key mismatch, different world size): do not edit it; report the layout it was saved with and the layout you are running.
- A job lost its last 40 minutes: shorten the save interval for the next attempt, and say so in the Run note.
- Stop and ask the person before deleting checkpoints, before resuming under a changed configuration, or before treating a resumed run as the same result.
