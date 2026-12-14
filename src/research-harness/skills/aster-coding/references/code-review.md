---
summary: Review a diff bug-first with cited evidence, a spec axis and a test-gap check; validate findings before reporting.
when: A diff, PR or agent-written change must be reviewed for bugs, missing tests or fit to the request.
triggers:
  commands: ['\bgh\s+pr\s+(?:diff|view)\b']
  prompt:
    [
      review this diff,
      review the diff,
      code review,
      review this pr,
      review the pull request,
      review my changes,
      review the changes,
      find bugs in,
      bugs in this change,
      would any test fail,
      does this change do what,
      spec axis,
      what did the agent change,
      review the agent's code
    ]
  ko:
    [
      코드 리뷰,
      코드 검토,
      디프 리뷰,
      diff 리뷰,
      pr 리뷰,
      변경 사항 리뷰,
      코드 변경을 검토,
      버그 있는지 리뷰
    ]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-code-review and its finding-validation, review-lenses and smell-baseline notes @2ab733f (MIT, (c) 2026 oh-my-hermes contributors); the smell list follows the Fowler and Beck catalogue. Rewritten for Aster; the research lens is Aster's own. -->

# Code review

Review reads and reports. It finds what is wrong with a change and shows how; the fix is a separate pass.

## Why

A review that opens with a summary and ends with "looks good" misses the quiet failures: a test that cannot go red, a fix that reached one of six identical sites, a read that failed and was treated as empty. Findings without a file and line cannot be checked, and a finding nobody tried to disprove is wrong about one time in ten.

## Do

1. **Scope.** Fix the base and head (`git merge-base origin/main HEAD`, then `git diff <base>...HEAD`). Read every changed file whole and the callers of what changed. First collect the written standards: `REVIEW.md`, `CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md`, linter and type-checker config; list the ones you looked for and did not find.
2. **Findings first.** Each has `path:line_range`, priority P0 to P3, confidence, and evidence (output you ran or a traced path). With no path and line it is an open question. `REVIEW.md` defines what blocks; without one, say which definition you used. Tell the person the verdict as "blocking issues found" or "nothing blocking found".
3. **Two axes, side by side.** Correctness and risk of the code as written; and spec, whether the diff does what the issue, plan or claim asked. A clean diff that does not do the job is a spec finding. With no request to compare against, write "spec axis not assessed" and why.
4. **Research lens** when the code trains or evaluates: statistics fit on all data, the test split used for early stopping or selection, metric definition changed between runs, train and eval preprocessing that differ, `model.eval()` or `no_grad` missing, seeds and dtypes, silent broadcasting, paths pinned to one machine.
5. **Same shape everywhere.** A fix must reach every place with the same fault: grep the pattern over sibling callers, subcommands and branches. A read, parse or hash that failed is unknown, not empty or equal; a list that guards access fails closed.
6. **Verification-gap lens** (run it first if only one fits): if this behaviour broke tomorrow, would any test go red? Skip pure formatting, comments and renames, but not a test change that weakens checks. Name what changed (return value, branch, error path, default), trace it to where a consumer sees it, state the smallest regression, read the test that should catch it. Findings: a regression no test would catch; a site that should adopt new behaviour, only when the diff shows it replaces the old one; a test that looks protective and is skipped, outside the normal run, or passes either way. Count a test only if it runs normally and asserts the changed value (not no-throw, snapshot-only, mock-call or end-to-end without output checks). Search by symbol and import before saying no test exists, and say how far you looked. List gaps with `path:line_range` and no priority.
7. **Validate before reporting.** Merge duplicates by root cause. Have a different reader (a fresh agent or another model; `aster-review` covers cross-model review) check each candidate against base and head, given the hypothesis and not a verdict. Drop it when: no step-by-step trace from input to wrong output; the behaviour is documented or intended; the trigger needs access the user cannot have; the harm is only theoretical; it is style presented as a bug. Result is confirmed, rejected or unresolved. Confirmed needs newly introduced behaviour, a reachable trigger and a concrete harm. A failed reproduction is not disproof. Keep unresolved security or data-loss risks visible as risks. With no second reader, write "independent validation unavailable"; your own second pass is not one.
8. **More lenses only for risk:** adversarial (end with a finding or what was attacked and held), edge cases (empty, one, many, maximum, absent, malformed, concurrent, error path), structure, and comments that claim more than a guard proves.
9. **Maintainability** is judged against the repo's own standards first. Baseline smells: mysterious name, duplicated code, feature envy, data clumps, primitive obsession, repeated switches, shotgun surgery, divergent change, speculative generality, message chains, middle man, refused bequest. One instance is a question, a pattern is a finding; usually P2 or P3. Skip what the linter already enforces, and review any `noqa`, `eslint-disable` or `type: ignore` the diff adds. Matching the surrounding style beats abstract purity.

## Don't

- Don't lead with a summary or praise.
- Don't report a finding you could not trace.
- Don't edit while reviewing; a fix goes to a separate writer pass.
- Don't hand your own earlier approval to the validator as evidence.

## Checklist

- [ ] Base and head named, every changed file read
- [ ] Each finding has path, lines, priority, confidence, evidence
- [ ] Spec axis stated or marked not assessed
- [ ] Gap lens run, or why not
- [ ] Candidates validated, with the reader named or "unavailable"
- [ ] Closing lists: checked and clean, could not assess, `Not checked:`

## Recovery

- No diff or target: ask one question to find it, or read the branch against its merge base.
- Tests fail or are missing: cite the command and do not call the change verified.
- Context is missing for a caller you cannot open: record the exact gap as unresolved, never as clean.
