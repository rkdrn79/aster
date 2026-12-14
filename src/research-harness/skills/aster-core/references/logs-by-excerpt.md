---
summary: 'Read a Run log as excerpts: the digest first, then log show --grep or --tail, and log search across Runs'
when: a Run failed or looks wrong and you need its log, or you look for an error across Runs
triggers:
  commands: ['(?:cli\.mjs|aster research)\s+(?:log\s+(?:show|search)|run\s+digest)\b']
  paths: ['**/train.log', '**/digest.json', '**/*.log']
  prompt:
    [
      log show,
      log search,
      read the log,
      why did the run fail,
      error in the log,
      run digest,
      training log,
      find the traceback,
      check its log,
      run logs,
      traceback from the last,
      whole log,
      logs for
    ]
  ko: [로그 확인, 로그 보여, 왜 실패, 에러 로그, 학습 로그, 트레이스백]
---

<!-- Original Aster text, moved and extended from the track skill's Token discipline section. -->

# Logs by excerpt

`aster research log show` and `aster research log search` return excerpts: line numbers with a few lines of context, capped at 12 KB. Lines read like `grep -n`: `N:` is a match, `N-` is context.

## Why

A training log runs to many thousands of lines, and every line you read is paid for on every later turn. The digest holds what you usually need (state, last metrics, the error hits and the end of stderr), so most failures are diagnosed without opening the log.

## Do

1. **Start with the digest:** `aster research log show --run <experiment>/<run>` (no options). It prints the Run digest, then the last 20 log lines. Read in this order:
   - `state` and `exitCode` (and `signal`): did it end, how.
   - `lastMetrics` per split (step and values): how far it got; a metric that is `nan` or stops moving is the first lead.
   - `errors`: hits with id `oom`, `traceback`, `nan`, `cuda-error`, `killed`, each with a count and the first and last line numbers. A hit whose `first` and `last` are close is one event; a large spread is a recurring condition.
   - `slurm`: job id, state, reason, exit code, node (for jobs `gpu submit` or `--link-run` tied to the Run).
   - `tail`: the last 20 stderr lines when it failed.
2. **Jump to the cause with the first error, not the last.** Take a line number from `errors[].first.line`, then `aster research log show --run <exp>/<run> --grep 'Traceback' --tail 3 --context 5`. The earliest traceback is usually the cause; later ones are fallout.
3. **Narrow with a regex:** `--grep 'nan|inf|overflow' --context 3`, or `--tail 50` for the end. `--grep` returns the newest matches; with `--tail n` it returns `n` excerpts (default 10). `--context` is at most 5; `--tail` at most 200.
4. **Search across Runs:** `aster research log search "out of memory"` or a regex in slashes, `'/nan|inf/'`; add `--run <exp>/<run>` to stay in one Run and `--limit` (default 10, at most 50; three per Run). Newest log first. Logs over 32 MiB are read from their last 32 MiB.
5. **A Run launched elsewhere** (a SLURM job you submitted yourself) has no digest until you build it: `node H/cli.mjs run digest <experiment>/<run>` once the job ended.
6. On an SSH host, run these in an Aster terminal on that host: they read the Run folders on the machine they run on.

## Don't

- Do not `cat`, `tail -f`, or open `train.log` whole; a hook trims what you read but the cost of choosing to read it is yours.
- Do not repeat the same `log show` to see "a bit more"; change `--grep`, `--context` or `--tail` once.
- Do not conclude from an `errors` hit alone: `nan` matches the text, not proof the loss was nan; open the line.
- Do not infer success from a log with no errors; the recorded exit and state decide.

## Checklist

- [ ] The digest was read before any grep.
- [ ] The cause cites a log line number and its text.
- [ ] Each claim about the failure names the Run ref and the command that shows it.
- [ ] A missing digest was rebuilt with `run digest` rather than guessed.

## Recovery

- No digest and no log: the Run never started or wrote elsewhere; check `run show <exp>/<run>` and the job's own `.out` file (`slurm-<id>.out`).
- The excerpt cuts off mid-error: rerun with a larger `--context` (at most 5) on that one line.
- The log is over 32 MiB: ask `--tail`/`--grep` for the end; the digest scanned the head and tail only.
- Stop and ask the person when the evidence needed is outside the Run folder (another host, a deleted log) and you cannot reach it.
