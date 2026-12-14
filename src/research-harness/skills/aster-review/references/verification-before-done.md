---
summary: 'What counts as done in research code: observed checks, failure origin, red-before witness, Not checked list.'
when: You are about to say a fix, change, test run or experiment step is done, fixed, verified or passing.
triggers:
  commands: ['pytest', 'new-run', 'run finish']
  prompt:
    [
      is it really fixed,
      the agent says all tests pass,
      did the test fail before the fix,
      verify before merge,
      prove it works,
      is it done,
      tests pass but,
      regression test for this bug,
      all tests pass,
      really ran,
      did the new test fail,
      fail before the fix,
      plain python outside,
      left to register,
      before i finish
    ]
  ko: [고쳤다고 하는데 확인, 정말 끝났는지, 테스트 통과 확인, 완료 검증, 고쳐졌는지]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-verification-gate @2ab733f (MIT, (c) 2026 oh-my-hermes contributors). Rewritten for research work; ML sections are Aster's own. -->

# Verification before done

"Done" is a claim; each part of it needs a check you observed. `node H/cli.mjs` is the research harness (`H` is the parent folder of the path that `aster research harness-path` prints).

## Why

Agents write "fixed", "verified" and "all tests pass" from a plan, a stale run or a green test that never failed. In research code the cost is higher: a metric test that cannot fail lets a wrong score into the paper, and a launch outside `run exec` leaves numbers with no Run behind them.

## Do

1. Record every check you rely on with: the command verbatim, its exit status, the scope it covered (a narrower run proves less), when it ran and whether the tree changed since, and one line of what the output said. A planned command, an old output or "should pass" is not a check.
2. Give each failing check an origin.
   - `introduced`: the same command passes at the base commit, or the failure points at a line the change added.
   - `pre_existing`: an observed run of the same command fails the same way at the base commit in a clean checkout: `git worktree add --detach <dir> <base-sha>`, run, then remove it. Do not stash or switch branches in the person's working tree.
   - `unknown`: otherwise. The missing evidence is the base-commit run.
     Name the proof beside the origin (a base run is an observation; a diff-line reading is an inference). A flaky test is `introduced` only when its failure rate at the new commit exceeds the base rate, both measured with the same command and N.
3. A fix needs a red-before witness: its new or changed test observed failing, for the bug's reason, on the pre-fix tree (the fix commit's parent). An import or collection error is not a witness. A test only seen green is not done: state `regression_witness_missing`. For an intermittent bug, give the failure rate over N runs before and 0 of N after, with N >= ln(0.05) / ln(1 - p), about 3 / p for pre-fix rate p.
4. Results and checkpoints are generated paths: `runs/*/metrics.jsonl`, `run.json`, `summary.json`, `claims.json`, checkpoints and artifacts under `.aster/experiments/`. Regenerate them (rerun through `run exec`, `organize`); do not edit them. A change that touches a generator and its output together is the right shape; one that touches only the output is not.
5. Refuse "done" and name the category, the excerpt and the remedy when the change has: a TODO, FIXME or stub in changed code; a skipped test with no linked reason; placeholder evidence ("TBD", "works as expected"); or a word like "fixed", "verified" or "passing" with no command behind it.
6. Launch hygiene. A training or evaluation started outside `run exec` leaves no Run, and the stop hook rule `stop-with-unregistered-run` notes it. Register it before finishing: `node H/cli.mjs new-run --experiment <slug> --name "<what varies>" --command "<the command>"`, and later `run finish --run <slug>/<run> --status succeeded|failed --exit-code <n> --note "<source>"` only from observed evidence (scheduler state, exit code). Agent completion is not Run success; only the recorded exit is.
7. Find tests that guard nothing: the expected value is computed by the code under test; there is no assertion; the test compares a value with itself; the model or metric is mocked away; a bare `except` swallows the failure. Probe it: flip a sign or return a constant in the metric or loss function, run the tests, and expect one to fail. If none does, they guard nothing; say so.
8. For a result, add the gate: `check --experiment <slug>`, `claim audit` (exit 1 on `mismatch` or `missing-evidence`) and `verify --experiment <slug> --json`; read `verdict`.
9. Verdict words: done only when required checks pass and nothing is stale or missing; hold, with the missing evidence named; blocked when a required check fails. A failing check stays a hold or block whatever its origin; a `pre_existing` one is worded "not charged to this change" with the base run named.
10. Always end with `Not checked:`: every file, behaviour or environment in scope that was not examined or could not run, each with a one-line reason, or `Not checked: none`. A report of findings alone reads as if the rest were clean.

## Don't

- Don't call it fixed because the new test passes; show it failing before.
- Don't count a green local run on a smaller scope as the full check.
- Don't edit `metrics.jsonl`, `summary.json` or a checkpoint to make a check pass.
- Don't suppress or skip a failing test; name it and its origin.
- Don't write a metric test whose expected value comes from the same function.

## Checklist

- [ ] Each check has command, exit status, scope, freshness
- [ ] Every failing check has an origin with its proof
- [ ] Fix has a red-before witness, or the rate before and after over the same N
- [ ] No generated path edited by hand
- [ ] No TODO, stub, skipped test or unsupported proof word in the change
- [ ] Any launch outside `run exec` registered with `new-run`
- [ ] Metric tests probed with a deliberate break
- [ ] `Not checked:` present

## Recovery

- Origin unknown and the base commit cannot be built: mark the claim hold and name the base run as the missing evidence.
- No way to regenerate a generated path: report it as unverified, with the command gap.
- A test cannot be made to fail before the fix: say the fix has no regression witness and show the reproduction that failed before and passed after.
- Stop and ask the person when the base commit is unknown, when a check needs a GPU or data you cannot reach, or when the only evidence is the agent's own claim.
