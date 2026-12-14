---
summary: Write the failing test first and watch it fail; test shapes that catch real breaks; golden runs for research code.
when: You are about to implement a feature or bug fix, or to write or change a test, in code with a runnable test command.
triggers:
  paths:
    [
      '**/tests/**',
      '**/test/**',
      '**/__tests__/**',
      '**/test_*.py',
      '**/*_test.py',
      '**/*.test.{js,ts,jsx,tsx,mjs}',
      '**/*.spec.{js,ts,jsx,tsx}'
    ]
  prompt:
    [
      tests first,
      test first,
      test-driven,
      tdd,
      red green,
      failing test first,
      write the test first,
      write a test for,
      write tests for,
      add a regression test,
      add a unit test,
      unit test for,
      unit tests for,
      add tests for,
      should i mock,
      pytest fixture,
      golden test,
      characterization test
    ]
  ko:
    [
      테스트 먼저,
      테스트부터,
      테스트 짜,
      테스트 코드,
      테스트 작성,
      유닛 테스트,
      회귀 테스트,
      목 대신,
      골든 테스트
    ]
---

<!-- Adapted for Aster from obra/superpowers skills/test-driven-development and its writing-good-tests note @522986d (MIT, (c) 2025 Jesse Vincent) and rlaope/oh-my-hermes agent-skills/omh-verification-gate test-authoring note @2ab733f (MIT; adapts mattpocock/skills). Rewritten for Aster; the research section is Aster's own. -->

# Tests first

A test you never saw fail does not prove it can. Write one failing test, make it pass with the least code, then clean up with the test green.

## Why

Tests written after the code pass at once, so they check what the code does, not what it should do, and they cover the cases you remembered. In research code the cost is a metric function, split or preprocessing step that is wrong and still "tested".

## Do

1. **Red.** One test for one behaviour, named for it. Run it (`pytest path::test_name`, `npx vitest run path`) and confirm it fails, for the missing behaviour and not a typo or import error. A test that passes at once checks existing behaviour; fix the test.
2. **Green.** The simplest code that passes. No options, hooks or generality the test does not ask for. If the test fails, fix the code, not the test.
3. **Refactor** only on green: names, duplication, helpers. Add no behaviour. Repeat with the next failing test.
4. **Before calling it done,** run the project's whole test command, even if the task named one file. A scope statement bounds the deliverable, not the verification. Name every failure that shows, including ones you did not cause.
5. **Bug fix:** first a test that reproduces it, red for the bug's reason; then the fix. No test and no recorded reason is not a fix.
6. **Name the break.** Before writing the body, say which production change should turn this test red, and whether that change is a bug or a decision. If you cannot name one, redesign the test around an observable behaviour. Derive the expected value without the code under test: a literal or hand-checked fixture, ideally a table of cases with literal `want` values. Constants, exact message wording and private structure are change detectors: they fire on redesign and sleep through bugs. Test the behaviour that depends on them.
7. **Pick the seam.** Drive the interface real callers use (public function, CLI command, route) and read results back through it. Say what a test there cannot see. Test your code's contract, not the framework's.
8. **Real thing, fakes at boundaries.** Assertions on a mock prove only that the mock exists. Fake only where the process leaves the repo's control: the clock, randomness and ids (pinned); a datastore (a throwaway instance of the same engine); a third-party service (below your wrapper, so parsing and retries run for real); the file system (a temp directory). Make doubles specific, mirror the full real structure, and keep test-only cleanup in test utilities rather than production classes. Hard to test without mocking everything means the code is too coupled: pass the dependency in.
9. **No correct seam.** A bug that needs two writers in one window or a retry re-entering a handler is not reproduced by calling the inner function. Try a barrier at an existing injection point or the real entry point. If the pattern is probabilistic, measure its hit rate over N runs on the pre-fix code. If it cannot run at any reachable seam, record "no correct seam" with the attempts, keep the reproduction loop as the verification, and do not write the shallow test.

## Research code

- **Test-first fits** deterministic pieces: metric functions (a tiny case worked by hand), split logic (no id in both train and test; same seed gives the same split), preprocessing shared by train and eval, loss values on a few elements, config parsing, shape and dtype contracts, a checkpoint save and load round trip.
- **Exploring a model** is a spike: write it throwaway, learn, delete it, then write the tests and rebuild. Once behaviour settles, pin a golden test: a tiny seeded CPU run (a few samples, two layers, ten steps) with an expected value recorded together with how it was produced. Compare floats with `pytest.approx` or `torch.testing.assert_close` and explicit `rtol` and `atol`.
- Mark GPU-only tests and skip them without CUDA. A test that launches a real training run belongs in a Run, not in the test suite.

## Excuses

| Excuse                     | Reality                                                        |
| -------------------------- | -------------------------------------------------------------- |
| Too simple to test         | Simple code breaks; the test takes seconds.                    |
| I'll add tests after       | They pass at once and prove nothing.                           |
| I tested it by hand        | No record, not repeatable, edge cases forgotten.               |
| Keep the code as reference | You will adapt it; that is testing after. Delete it.           |
| Need to explore first      | Fine: throw the exploration away, then start with the test.    |
| Mocking is faster          | Then the test checks the mock. Unmock or delete the assertion. |

Ask the person before skipping tests for a throwaway prototype, generated code or config files.

## Checklist

- [ ] Each test seen failing for the right reason before its code
- [ ] Expected values come from outside the code under test
- [ ] Mocks only at boundaries; none asserted on directly
- [ ] Whole suite run, every failure named

## Recovery

- A test cannot be made red before the change: say so, and show the reproduction that failed before and passed after.
- A test is flaky: run it N times, then look for shared state, the clock or ordering; a retry or a sleep is a mask, not a fix.
