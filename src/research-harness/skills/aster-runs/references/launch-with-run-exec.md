---
summary: 'Launch every training or eval through run exec: preflight, metric and media lines, W&B, long runs, naming'
when: you are about to start a training or evaluation process, or write a launch command or job script
triggers:
  commands:
    [
      '(?:cli\.mjs|aster research)\s+(?:run\s+exec|preflight)\b',
      '(?:^|[;&|(\n])\s*(?:torchrun|accelerate\s+launch|deepspeed|python[0-9.]*\s+\S*(?:train|finetune|eval)\S*\.py)'
    ]
  prompt:
    [
      run exec,
      launch an experiment,
      launch the run,
      start a run,
      start the training,
      training with seed,
      new run,
      preflight,
      metric lines,
      aster_metric,
      report metrics,
      metrics and images
    ]
  ko: [학습 돌려, 학습 시작, 실험 돌려, 실험 실행, 런 등록, 시드 돌려]
---

<!-- Moved from the track skill's "Launch every run through run exec". Pre-flight checks adapted from fcakyon/labrat plugin/skills/launch @d83dd28b (MIT, (c) 2026 Fatih Cagatay Akyon). Rewritten for Aster. -->

# Launch every run through `run exec`

`run exec` creates the Run, records the project repository's HEAD, dirty flag and `code.patch` (a `--cwd` inside a nested repository such as `third_party/x` is listed under `code.nested`, never taken for the project's code), the host, argv, the SLURM job it runs in and your agent identity, tees output to `train.log`, records metric lines in `metrics.jsonl`, and writes the observed exit to `run.json`. `H` is the parent of the path `aster research harness-path` prints.

## Why

A process started any other way leaves numbers nobody can trace to code, config or an exit status. A 12-hour run that dies at step 300 from a wrong path or a stale default is a lost day; the checks below cost a minute.

## Do

1. **Preflight.** `node H/cli.mjs preflight --experiment <slug> --json`. Resolve blockers by recording the real question, primary metric or conflicting split in the brief; never invent values to pass it. Warnings (no baseline for the first Run, unknown dataset revision) stay visible in the Run report. It is read-only: it does not authorize a proposal or reserve compute.
2. **Check the launch itself.** Diff the config against the most similar earlier Run (`diff -u <old config> <new config>`) and explain each line: `num_workers`, per-device vs global batch, LR scaled with batch, betas and weight decay, precision, accumulation steps, `seed`. Confirm every path with `ls` (dataset, checkpoint, output parent, config); never trust one recalled from memory. Commit the code first.
3. **Launch:**
   ```bash
   node H/cli.mjs run exec --preflight --experiment <slug> --name "<what varies>" \
     --metric-def loss:minimize --metric-def acc:maximize -- python train.py --lr 3e-4
   ```
   The name says what varies, in plain words (`C seed 42`, `lora r16 lr3e-4`), not `run-1`. `--cwd`, `--config <project json>`, `--dataset-id` are available. The exit code is the command's. Add `--json` to get one result object on stdout (the command's output goes to stderr).
4. **Metric lines**, one per observation, on stdout or stderr (print from rank 0 only under multi-GPU):
   ```python
   import json
   def log_metrics(step, split, **metrics):
       print("ASTER_METRIC " + json.dumps({"step": step, "split": split, "metrics": metrics}), flush=True)
   ```
5. **Media**: announce each saved image, video or audio sample; the harness records it in the Run's `media.jsonl` for the gallery (inside the project; png jpg gif webp, mp4 mov webm, wav mp3 flac ogg; others are refused with a notice):
   ```python
   import json, os
   def log_media(path, step=None, label=None, sample_id=None):
       print("ASTER_MEDIA " + json.dumps({"path": os.path.abspath(path), "step": step, "label": label, "sampleId": sample_id}), flush=True)
   ```
6. The command sees `ASTER_RUN_REF`, `ASTER_RUN_DIR` and `ASTER_RUN_ARTIFACTS`; write outputs to the artifacts directory.
7. **W&B** (when the project turns it on: `"wandb": {"enabled": true, ...}` in `.aster/project.json`, set from the app's project menu): `run exec` copies the metric lines to a W&B run named after the Run and grouped by its Experiment, using the host's `wandb login`. Keep printing `ASTER_METRIC` lines; do not add a second `wandb.init()` with the Run's name or ID. A script that already calls `wandb.init()` may keep it: the command gets `WANDB_PROJECT`, `WANDB_ENTITY`, `WANDB_RUN_GROUP`, `WANDB_TAGS`. A W&B warning never fails the Run; `wandb sync --run <ref>` resends.
8. **Long runs:** start in the background, note the `[aster] started <experiment>/<run>` line on stderr, then wait as `aster-runs` says and end your turn. If `aster research --help` lists neither `wait` nor `watch`, check `run show <ref>` or `run list --state running` at sensible intervals.
9. One Run is one execution attempt: reruns and seeds are new Runs. A metric's `split` names data (`train`, `val`, `test`), never a seed; the seed goes in the config and the name. A rerun keeps its name; Aster numbers repeats as attempts and marks a failed attempt superseded once a later one succeeds.
10. Not sure a command is allowed? `node H/cli.mjs rules check --command '<command>'`.

## Don't

- Do not run `python train.py`, `torchrun`, `accelerate launch`, `deepspeed` or `sbatch` of a train script outside it; never launch merely to fill records.
- Do not report a Run's outcome from the agent's completion; only the recorded exit counts.
- Do not wrap each node of a multi-node job in its own `run exec`; wrap the launcher once.
- Do not name Runs with internal codes or reuse a name for a different configuration.

## Checklist

- [ ] `preflight` ran; blockers are resolved from real answers.
- [ ] Config diffed against a reference Run; paths exist; code committed.
- [ ] Command goes after `--`; `--name` says what varies; seed is in the name.
- [ ] Metrics print as `ASTER_METRIC` lines with a data `split`.
- [ ] The `[aster] started` line was noted and a wait or watch is set.

## Recovery

- `run exec` refuses a launch (rule): apply the fix it prints; see `aster-core` for the rules.
- The job script already calls `run exec`: add `# aster: allow-launch` to the outer command only.
- The run died at once: `aster research log show --run <exp>/<run>`, fix the cause, start a new Run.
- Restart or kill: cancel the scheduler job (`scancel <id>`), delete stale checkpoints and tracker runs only after the person agrees.
- Stop and ask the person when no reference config exists, the dataset path is unknown, or the launch needs more GPUs than the budget shows.
