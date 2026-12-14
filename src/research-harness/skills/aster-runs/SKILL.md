---
name: aster-runs
description: 'Launches, waits on and triages training and eval Runs on local, SLURM and other servers through run exec. Use when starting a Run, checking a job, or reading sbatch, squeue, torchrun, GPU budget or checkpoint output (런, 슬럼, 대기열, 체크포인트). Not for NaN or divergence (aster-debug) or statistics (aster-analysis).'
metadata:
  display-name: Aster runs
  short-description: Launch, wait on and triage GPU runs
---

# Run experiments through Aster

Launch, record, wait for and triage Runs on the local machine and on SLURM GPU hosts. Follow `aster-core` too: `H` below is the harness folder it explains (the parent of the path `aster research harness-path` prints).

## Rules

- Launch every training or evaluation with `node H/cli.mjs run exec` (or a job script that calls it). A process started any other way leaves numbers nobody can trace.
- One Run is one execution attempt. Reruns, seeds and resumes are new Runs; a metric's `split` names data, never a seed (`--name "C seed 42"`).
- Agent completion is not Run success; only the recorded exit is. Report an outcome from `aster research status` or `run show`, and say "unknown" when nothing records an end.
- Wait with `aster research wait` (background, jobs under about 25 minutes, Claude only) or `aster research watch`, then end your turn. Never sleep, loop, `tail -f` or re-check the same job.
- On a SLURM host with GPU limits, submit through `aster gpu submit`, not `sbatch`; a held job is not an error and is not yours to release or cancel.
- Request only the GPUs the code uses; one GPU first; always pass `--gpus`. For a model you have not run here, size it first with `aster gpu fit` (GiB per GPU, GPUs needed, what to change); it is arithmetic, so the first Run's peak memory still decides.
- Read a failure through the digest (`aster research log show --run <exp>/<run>`), not the whole log; the earliest traceback is the cause.
- Do not change precision, batch size, world size or the LR schedule on a resume and call it the same run.
- Stop and ask the person before cancelling jobs, deleting checkpoints, using another server, or raising a GPU request past the budget.

## Route

Open a reference as `references/<topic>.md` beside this file, or run `aster skills get aster-runs --reference <topic>`.

| Situation                                                                                 | Read                                   |
| ----------------------------------------------------------------------------------------- | -------------------------------------- |
| About to start a training or eval: preflight, `run exec`, metric lines, naming            | `references/launch-with-run-exec.md`   |
| A job or Run is running and you need its result without polling; watch conditions, sweeps | `references/waiting-without-tokens.md` |
| Submit under the GPU budget: `aster gpu status` and `submit`, held jobs, `--link-run`     | `references/gpu-budget-and-submit.md`  |
| Pending, killed, timed out, QOS or GRES limit, empty output, wrong GPUs                   | `references/slurm-triage.md`           |
| Time limit or preemption; write or check a resume path                                    | `references/checkpoint-and-resume.md`  |
| One job across several nodes; rendezvous; per-rank failures                               | `references/multi-node-launch.md`      |
| A Run ended, or a Run was launched outside `run exec` and needs a record                  | `references/when-a-run-ends.md`        |
| GPUs are full at home and the Run could go to another server                              | `references/other-server-runs.md`      |

NaN, divergence, hangs and OOM belong to `aster-debug`; turning finished Runs into numbers belongs to `aster-analysis`.

## Waiting for jobs and Runs (costs no tokens)

- Short (about 25 minutes or less), Claude: `aster research wait --job <id>` or `--run <exp>/<run>` with the Bash tool's `run_in_background: true`; end your turn; Claude wakes you once. It prints nothing meanwhile. Exit 0 all succeeded, 2 something failed, 75 timed out still running, 1 error.
- Long, unknown, another agent, or a person should know: `aster research watch --run <exp>/<run> --on exit` (add `failed`, `nan`, `stall:<minutes>`, `log:<regex>`, `metric:<name><op><value>`), then end your turn.
- Several jobs: one sweep, `aster research watch --job 1,2,3 --on all-exit`.
- Woken: read `aster research status --run <exp>/<run> --json` before acting. "Watch delivery failed" or silence: `aster research watch list` once.
- The poll guard denies long sleeps, `tail -f` and the 3rd status check of one job in 10 minutes. `# aster: allow-wait` is for one debugging check, never for waiting. Details: `references/waiting-without-tokens.md`.

## Workflow

- [ ] `node H/cli.mjs preflight --experiment <slug> --json`; resolve blockers from real answers, never invented values.
- [ ] New or larger model: `aster gpu fit --model <preset> --vram <GPU name or GiB> --batch <n> --seq <n>` (add `--mode train`), and pick `--gpus` from its answer.
- [ ] Check the budget: `aster gpu status --json` (SLURM host) and, before submitting, `aster gpu submit ... --dry-run`.
- [ ] Launch: `node H/cli.mjs run exec --preflight --experiment <slug> --name "<what varies>" -- <command>` (inside the job script on SLURM, via `gpu submit --run` or `--script`).
- [ ] Note the `[aster] started <experiment>/<run>` line, create the wait or watch, end the turn.
- [ ] On wake-up: `aster research status --run <ref> --json`, then follow `references/when-a-run-ends.md` (organize, check, run show, annotate).
- [ ] A failure: digest first (`aster research log show --run <ref>`), then `references/slurm-triage.md` for the scheduler side or `aster-debug` for the training side.

## Gotchas

- `nvidia-smi` does not work on SLURM login nodes, and "PD" in `squeue` is pending; read the reason with `squeue --me -o "%i %T %r"`.
- `--link-run` overrides `#SBATCH --output`; the job's output goes to the Run's `train.log`.
- `--gpus` is not read from `#SBATCH` lines; for several nodes it is the total across nodes.
- A multi-node job is one Run: wrap `srun` once, not each node. Print metrics from rank 0 only.
- A requeued job re-executes the script, so it makes a new Run with the same name; Aster numbers the attempts.
- A watch on metrics alone still reports the end of the Run and closes.

## Good / bad

- Good: `run exec ... -- python train.py`, then `aster research watch --run lora-r16/seed-42 --on failed,nan,stall:30 --on exit`, then end the turn.
- Bad: `nohup python train.py &` followed by `sleep 600; tail train.log` in a loop; the launch is untraceable and every poll re-reads the conversation.
- Good: "val_loss 0.41 at step 12k from `research status`; exit recorded 0".
- Bad: "the job should be done by now".

## Recovery

- `run exec` blocked by a rule: apply the fix text; add `# aster: allow-launch` only when the job script already calls `run exec`.
- Job pending: `references/slurm-triage.md` before resubmitting. Job held: report id and reason; do not release.
- Run died: digest, then the cause; start a new Run for the fix; never edit the failed one.
- Process killed with the session: the exit is unknown; check `sacct`, then `run finish --note "<source>"` only from observed evidence.

## Do not use when

- The loss is NaN, diverges, hangs, runs out of memory or differs run to run: use `aster-debug`.
- You are computing significance, seed spread or a results table: use `aster-analysis`.
- You are planning which experiments to run, or the budget for them: use `aster-experiment-design`.
