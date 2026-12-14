<!-- Original Aster text, moved from the track skill's "When a Run ends" and "When you cannot wrap the process". -->

# When a Run ends, and Runs you could not wrap

## Why

A Run's record is only as good as what you write at its end: the summary, the findings and one honest note. Without them the next reader sees a green exit and no idea what changed or whether it beat the baseline.

## Do

**A. A Run launched through `run exec`** (after it returns, or when a watch wakes you), before you report or launch anything else:

1. `node H/cli.mjs organize --run <ref> --json` refreshes `summary.json` (`run exec` and `run finish` already wrote it; organize again after attaching media or outputs). It gives the brief's primary metric (last, best), the baseline's, and the difference.
2. `check --run <ref>`, `run show <ref>`, and `media --run <ref>`: read the exit, metrics, log tail, and the samples it produced. For a failure start from `aster research log show --run <ref>`.
3. Record each problem you can back with evidence with `quality add` (the quality-and-proposals reference of `aster-core`). If the brief has a rubric, judge the outputs with `rate add --by agent`.
4. Leave one note: `run annotate --run <ref> --text "<what changed>; <primary metric> <value> vs baseline <value> (<n> seeds); <anything odd>"` (at most 2000 characters). Write only what the files show.
5. Follow the brief's `agentPolicy` for the next Run (`proposals: approval|budgeted|off`).

**B. A Run you could not wrap** (SLURM, a remote host, a process already running). If the job runs on a filesystem that contains the project, put the `run exec` line inside the job script (with `aster gpu submit --run "node H/cli.mjs run exec ... -- python train.py"`). Otherwise register and close it by hand:

```bash
node H/cli.mjs new-run --experiment <slug> --name "<name>" --command "<exact command>"
node H/cli.mjs run log-metric --run <slug>/<run> --step 100 --split val loss=0.41 acc=0.88
node H/cli.mjs run finish --run <slug>/<run> --status succeeded|failed|cancelled --exit-code <n> --note "<source>"
node H/cli.mjs run attach-artifact --run <slug>/<run> --file <path> [--mode reference] \
  [--kind image|video|audio --step <n> --label <name> --sample <id>]
```

Call `run finish` only from observed evidence (scheduler state, exit code, the person's report) and name it in `--note`. Use `--mode reference` for large checkpoints; it hashes but does not copy. For a job that already ended, `run digest <experiment>/<run>` builds the log digest.

## Don't

- Do not report a result before `organize`, `check` and `run show`.
- Do not call `run finish` with a status you only expect; "succeeded" needs an observed exit.
- Do not write metrics by `run log-metric` that the job did not print or save.
- Do not put numbers into the note that the files do not show, and do not mark findings accepted or dismissed.

## Checklist

- [ ] `organize --run` ran after the last attachment.
- [ ] Exit, metrics, log tail and media were read.
- [ ] Each backed problem has a `quality add` record.
- [ ] One `run annotate` note states the change, the metric against the baseline, and the seed count.

## Recovery

- `check` fails on a Run: open the finding, fix the cause or record it; do not delete it.
- The exit is unknown (the process was killed with the session): report "unknown", check the scheduler (`sacct`), and use `run finish --note` with that source.
- Metrics missing because the script did not print `ASTER_METRIC` lines: say so; fix the script and run again as a new Run.
- Stop and ask the person when the end state cannot be observed, or when the result disagrees with the baseline in a way that changes the plan.
