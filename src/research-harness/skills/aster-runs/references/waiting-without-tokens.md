---
summary: 'Wait for jobs and Runs without sleep or polling: aster research wait, watch, sweeps, wake-ups, conditions'
when: a job or Run is running and you need its result, or you are tempted to sleep, loop, tail -f or re-check status
triggers:
  commands:
    [
      '(?:cli\.mjs|aster research)\s+(?:wait|watch)\b',
      '(?:^|[;&|(\n])\s*(?:sleep\s+\d+|watch\s+-n|squeue|sacct)\b',
      'tail\s+-f'
    ]
  prompt:
    [
      wait for the run,
      wait for the job,
      wait until it finishes,
      tell me when it ends,
      notify me when done,
      keep checking,
      poll the job,
      check on the job,
      is it done yet,
      sleep loop,
      tell me when all,
      all of them are done,
      burning tokens,
      without burning
    ]
  ko: [끝날 때까지 기다려, 끝나면 알려줘, 기다려줘, 잡 상태 확인, 계속 확인, 기다렸다가]
---

<!-- Original Aster text (P1-W waiting guidance, moved from aster-core and the retired aster-gpu wait section). -->

# Waiting for jobs and Runs (costs no tokens)

## Why

Every poll re-reads the whole conversation. A sleep loop or repeated `squeue`, `sacct` or log read spends tokens on every turn while nothing changes. `aster research wait` and `aster research watch` do the waiting outside the model and wake you once, with evidence.

## Do

1. **Job or Run expected to end within about 25 minutes (Claude only).** Run `aster research wait --job <slurm-job-id>[,<id>...]` with the Bash tool's `run_in_background: true`, then end your turn.
   - `--run <exp>/<run>[,...]` waits on Runs instead of jobs; `--any` returns at the first end; `--server <name>` waits on another host.
   - Claude wakes you once when it exits, with one summary per item: state, exit code, elapsed time, last metrics, and the last 5 log lines on failure.
   - It prints nothing while it waits: do not read its output file, sleep or poll. It dies with the Claude process and tells no person.
   - Exit codes: 0 everything succeeded; 2 something failed; 75 timed out while still running (it prints the `watch` command to hand over to); 1 error.
2. **Longer or unknown duration, an agent other than Claude, or a person should be told.** `aster research watch --job <id> --on exit` (or `--run <exp>/<run> --on exit`), then end your turn. Aster wakes you with the result.

   ```bash
   aster research watch --run lora-r16/seed-42 --on failed,nan,stall:30 --on 'log:OOM|Traceback'
   aster research watch --run lora-r16/seed-42 --on 'metric:val_loss<0.3,exit' --message "If it beats baseline-r8, start the r32 sweep"
   ```

   - **`exit`**: the Run or job ended in any way.
   - **`failed` / `succeeded`**: it ended that way; timeout, OOM and node failure count as failed.
   - **`started` (jobs)**: the SLURM job left PENDING.
   - **`metric:<name><op><value>`**: a metrics row has that metric `<`, `<=`, `>` or `>=` the value (Runs).
   - **`nan`**: a metric is NaN or infinite (Runs).
   - **`stall:<minutes>`**: the job runs but neither metrics.jsonl nor train.log grew for that long.
   - **`log:<regex>`**: a new log line matches; put it last or in its own `--on`.

   Quote metric and log conditions for the shell. Each condition fires once; a watch on metrics alone still reports the end and closes. `--project` defaults to the project around the current directory; add `--server <host>` for a Run on an SSH host with no linked job. Local Runs are checked every 15 s and SSH Runs every 60 s. `--notify none` sends only a desktop and phone notification.

3. **Several jobs or Runs: one sweep**, not one watch each: `aster research watch --job 1,2,3 --on all-exit` (others: `any-exit`, `any-failed`; `--run x,y` for Runs). One wake-up lists every target's end state and the log tail of failures, then the sweep closes; targets still running are no longer watched.
4. **How wake-ups arrive.** Aster batches them per chat (events within a few minutes become one wake-up, at most 4 per hour) and holds whatever ended while Aster was not running. The person, or you on their word, releases those with `aster research watch wake <id>|--all`. `aster research watch list` shows watches and what fired; `watch cancel <id>` stops one.
5. **When woken, read the Run before acting:** `aster research status --run <exp>/<run> --json` (recorded execution, SLURM state and reason, last and best metrics, last log lines, active watches). Your turn ending is not the Run succeeding; report an outcome only from that record, and say "unknown" when nothing records an end.

## Don't

- Do not wait with `sleep`, sleep loops, `tail -f`, heartbeat loops, or repeated `squeue`, `sacct` and log reads.
- Do not read a background `wait`'s output file.
- Do not create a second watch after the first printed that it exists; do not use one watch per job for a set.
- Do not use `# aster: allow-wait` for waiting; it is for one deliberate status check while debugging.

## What the poll guard denies

Long sleeps, loops and `tail -f` in the foreground; the 3rd status check of the same job within 10 minutes; the 3rd read of the same background task's output. Background commands are exempt.

## Checklist

- [ ] One `wait` (short job, Claude) or one `watch` or sweep (long, other agents, person to be told) exists.
- [ ] The turn ended after creating it.
- [ ] On wake-up, `research status` was read before any conclusion.

## Recovery

- A message says "watch delivery failed", or the person says nothing happened: check `aster research watch list` and the job state once, then continue.
- Exit 75 from `wait`: run the `watch` command it printed.
- Held events after Aster was closed: ask the person, then `aster research watch wake --all`.
- Stop and ask the person when the job state is unknown and no record shows an end, or before cancelling a job (`scancel`) that is not yours.
