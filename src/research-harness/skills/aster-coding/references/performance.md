---
summary: Measured speed and memory work on ordinary code - baseline, profile, one change, repeat, prove cause, set a budget.
when: A script, library, pipeline or service is slow, a speed-up or a regression budget is needed, or a leak must be proved by revert.
triggers:
  commands:
    [
      '\b(?:hyperfine|cProfile|pyinstrument|scalene|tracemalloc|memray|valgrind|heaptrack)\b|\bperf\s+(?:stat|record)\b'
    ]
  prompt:
    [
      make this faster,
      make it faster,
      faster without changing,
      speed up this function,
      speed up this script,
      optimize this function,
      optimize this code,
      performance regression,
      performance budget,
      benchmark this,
      hot path,
      profile this script,
      p95 latency,
      slow preprocessing,
      slow ci,
      slow test suite,
      test suite takes,
      ci takes,
      build takes,
      cpu bound
    ]
  ko:
    [
      이 함수 최적화,
      코드 최적화,
      성능 개선,
      속도 개선,
      더 빠르게,
      성능 벤치마크,
      프로파일링,
      전처리 최적화
    ]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/ulw-perf @2ab733f (MIT, (c) 2026 oh-my-hermes contributors). Rewritten for Aster; the same-output check and the research examples are Aster's own. -->

# Performance work on ordinary code

Measure first, change one thing, measure the same way again, and trust only a delta larger than the noise. For a training loop (loader or GPU bound, AMP, compile warm-up, peak GPU memory) read `aster skills get aster-debug --reference research-code-performance` instead.

## Why

Most slowness is guessed at. A restart that "fixed" a leak, a cache that hid a slow query, or a speed-up seen once on a busy laptop leaves the cause unfound and the next regression unnoticed. A fast version that returns different numbers is a bug in a research script, not an optimisation.

## Do

1. **Evaluator before any edit.** Write down the command, the workload (input size, data, model), the environment (machine, load, library versions, commit) and the metric (seconds, rows/s, peak MiB). With no runnable command, make one first (`hyperfine --warmup 3 --runs 10 '<cmd>'`, or a script that times the hot call). Ask the person for the workload and tolerance when you cannot infer them.
2. **Baseline as repeats.** At least 5 runs, warm-up dropped, report median and range. A delta inside the range is no result. Run in the same conditions each time; a different node, load or cached input is a different experiment.
3. **Find the hot path with a profile, not a hunch.** CPU: `python -m cProfile -o out.prof <script>` then `pstats`, or `pyinstrument`; `perf record` for native code. Memory: `tracemalloc` snapshots before and after, or `memray run`. I/O and queries: count calls and bytes before touching code. Rank at most three hypotheses by measured share of time; ignore code that is not on the profile.
4. **One reversible change per round,** re-measured the same way. If the number does not move, revert it and re-rank; do not stack fixes. Common wins, in order: remove repeated work (a query or file read inside a loop, a recompiled regex), a better algorithm or data structure, batching and vectorising per-row Python, caching keyed by input and code version, then parallelism.
5. **Same output.** Before and after, run a fixed sample with a pinned seed and compare results exactly, or within a stated tolerance for floats. A speed-up that moves a metric is a different experiment: say so and stop.
6. **Leaks and growth.** A restart, cache flush or bigger limit is not a fix. Show memory over N iterations rising, change one thing, and show it flat; revert the change and show it rising again. That revert is the proof of cause.
7. **Budget.** For a lower-is-better metric, set the limit to baseline x (1 + tolerance); higher-is-better, baseline x (1 - tolerance). Tolerance is at least the observed range. Name the check that enforces it (a CI step or a test with a time ceiling), and say if none exists.
8. **Report** baseline, change, new median and range, the same-output result and the budget, from observed runs. A step not run stays "not measured".

## Don't

- Don't optimise code the profile never shows.
- Don't present a restart or a bigger instance as the fix.
- Don't compare a run from yesterday with one from today without the same load and input.
- Don't change numerics, seeds or data order to gain speed without telling the person.

## Checklist

- [ ] Command, workload, environment and metric written before the first edit
- [ ] 5 or more baseline runs with median and range
- [ ] Profile names the hot path
- [ ] After-change runs under identical conditions, delta larger than the range
- [ ] Outputs identical on a pinned sample
- [ ] Budget and its enforcing check stated

## Recovery

- No way to run the workload: stop and build the evaluator before touching code.
- Numbers swing more than the effect you want: fix the noise (pin threads with `OMP_NUM_THREADS`, quiet the machine, more repeats) or call it undetectable.
- Optimising made output differ: revert, and report the speed and the difference as a trade for the person to decide.
