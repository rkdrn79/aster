---
summary: Clean up messy or AI-generated code without changing behaviour - lock first, single-smell passes in a fixed order.
when: Code needs dead code, duplication, needless layers or boilerplate removed, or a behaviour-preserving refactor.
triggers:
  prompt:
    [
      clean up this code,
      clean up this script,
      deslop,
      ai slop,
      remove dead code,
      dead code,
      dedupe this,
      duplicated code,
      behavior-preserving,
      behaviour-preserving,
      refactor without changing,
      without changing results,
      without changing behavior,
      needless abstraction,
      anti-slop,
      tidy this module
    ]
  ko: [코드 정리, 죽은 코드, 데드 코드, 중복 코드, 슬롭, 결과는 그대로, 리팩터링, 리팩토링]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-ai-slop-cleaner and its cleanup-passes note @2ab733f (MIT, (c) 2026 oh-my-hermes contributors); the deletion test adapts mattpocock/skills (MIT). Rewritten for Aster; the research lock is Aster's own. -->

# Slop cleanup

Remove code that should not exist while behaviour stays the same, one kind of smell per pass, with a check after each pass.

## Why

A single diff that deletes dead code, renames, and reshuffles tests cannot be reviewed for behaviour, and one wrong deletion reverts all three. Cleanup done without a lock quietly changes results, which in research code means a number in the paper.

## Do

1. **Scope.** A file list from the person is the whole territory. Findings outside it go in "out of scope" in the report; they are never edited.
2. **Lock behaviour (pass 0).** For each file in scope, name a check that goes red if its behaviour changes. If there is none, write a characterization test first or cut the scope. In research code the lock is a seed-pinned golden metric on a tiny split (or a hash of the outputs for a fixed input), run before and after. Never change seeds, data order or numerics during cleanup.
3. **Classify before deleting.** Each finding gets one category: duplication (one decision encoded twice); dead code (unused symbols, unreachable branches, commented-out blocks, flags nothing reads); needless abstraction (layers that only forward, interfaces with one implementation, config that never varies); boundary violation (reaching into another module's internals, circular imports); missing tests (no lock, or tests that assert nothing); templated defaults (comments that restate the code, placeholder docstrings, unused copied config).
4. **Detection when no smell was named.** Hand back an inventory before editing. Python: the repo's lint gate, `ruff check`, `vulture`, and a grep for clusters of `noqa` and `type: ignore`. JS and TS: the repo's ESLint gate, `knip`, `tsc --noEmit`. Any stack: `git log --follow` on suspicious files; code no commit has touched and nothing imports is the first candidate. Tool output is a candidate list, not a verdict.
5. **Caller check before a symbol is deleted.** No in-repo caller does not mean dead. Rule out: a public export of a published package; an entry point or plugin in the manifest; a string or reflective lookup (`getattr`, registries keyed by name; grep the name as a string); a name a framework discovers (routes, signal receivers, fixtures, ORM models, serializers, config-registered modules); callers in another repo. Otherwise list it under remaining risks.
6. **Passes, in order, verifying between each:** dead code (deletion only, no renames or moves); duplicates (one owner, call sites move to it); naming and error handling (rename what misleads, surface what is swallowed, no structural moves); test reinforcement (add the locks the new shape needs, delete tests that assert nothing). If a check goes red, fix or revert that pass before the next. Never carry a red gate forward.
7. **Deletion test for a layer.** Inline it only if deleting it makes its complexity vanish. If the same complexity would reappear at the call sites, it stays, whatever its caller count. Keep a single-implementation interface only when tests use a second adapter. Prefer deletion and reuse over new abstractions, and add no dependencies.
8. **Closing report, four parts:** changed files (with counts per pass), simplifications by category, behaviour lock (commands run before and after, with their results), remaining risks (found and deliberately not touched, with why).

## Review mode

To judge a cleanup someone else drafted, open nothing for writing. Read the plan, the diff and the before and after checks, and ask per category what survived. Then ask what belongs to no category: does any hunk change behaviour the plan did not mention? That finding outranks the rest. Report in the code-review shape with a verdict. The pass that wrote the cleanup never approves it; a reviewer who starts fixing has become the writer.

## Don't

- Don't bundle categories into one diff.
- Don't widen the file list silently.
- Don't call behaviour preserved without a before and after run.

## Checklist

- [ ] Lock named for every file in scope and run before the first edit
- [ ] Each finding classified; caller check done before deletes
- [ ] One pass per commit-sized diff, checked between passes
- [ ] Four-part report written

## Recovery

- Lock cannot run: keep the inventory, mark the lock unresolved, start no risky edits.
- A pass fails verification: keep the last good pass, hand back the small diff and the failed check, fix or revert before continuing.
