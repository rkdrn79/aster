---
summary: Run the evidence gate, trace paper numbers to Runs, grade each claim by type, and report observed, unresolved, bounded.
when: You are about to report a Run result, compare Experiments, or cite result numbers in a manuscript.
triggers:
  commands: ['verify --experiment', 'claim (audit|scan|refresh)', 'quality add']
  paths: ['.aster/claims.json']
  prompt:
    [
      verify this result,
      audit the claims,
      check the numbers in the paper,
      can i trust this number,
      before reporting the result,
      does the evidence support,
      claim audit,
      numbers match the runs,
      evidence gate,
      report the result
    ]
  ko: [결과 검증, 논문 숫자 확인, 주장 근거, 클레임 감사, 숫자들이 근거, 근거가 있는지, 인용할 숫자]
---

<!-- Adapted for Aster from wanshuiyin/Auto-claude-code-research-in-sleep skills/result-to-claim @676f77f0 (MIT, (c) 2026 wanshuiyin) and fcakyon/labrat plugin/skills/paper-check @d83dd28b (MIT, (c) 2026 Fatih Cagatay Akyon). The verify-gate steps are Aster's own text. -->

# Claims audit

This reference reads records; it starts no agent, reruns no training, and approves no scientific conclusion. `node H/cli.mjs` is the research harness (`H` is the parent folder of the path that `aster research harness-path` prints).

## Why

An exit code 0 gets read as "verified". A manuscript number can have no Run behind it, a "because" can rest on a correlation, and "across settings" can mean one dataset. Judging such a claim before checking that its cited file exists wastes the judgment.

## Do

1. Read `node H/cli.mjs context --experiment <slug>` and `brief show --experiment <slug>`. State the question, primary metric, baseline, evaluation dataset, split and revision, and which facts are missing.
2. Run `node H/cli.mjs verify --experiment <slug> --json` (add `--run <experiment>/<run>` for one Run, `--paper` before reporting manuscript numbers). It reads records only: catalog validation, Run states, open rule and recorded findings, claim audit, and a heuristic manuscript-number scan; catalog validation covers the whole project even when `--experiment` scopes the rest. `blocked` exits 1; `needs_review`, `insufficient_evidence` and `checks_clear` exit 0. Exit code 0 does not mean verified: read `verdict`. `checks_clear` says the automated checks found no open issue; it is not proof, replication or endorsement.
3. Existence check first, no judgment yet: `claim audit` (exit 1 on `mismatch` or `missing-evidence`; `stale` means the metrics file changed after the claim) and `claim scan` (result-like numbers with no claim). Confirm each cited Run, metric, split and step exists. Fix or list every gap before grading claims.
4. Trace each relevant finding id to its evidence (metric, log lines, run manifest, sample or source file), and each manuscript number from sentence to claim to Run to `metrics.jsonl` line. Read the raw file for claims that matter. Check exact match, one rounding convention, percent against fraction, numbers left over from an earlier Run, counts and units (subjects against examinations). `--paper` scans the whole manuscript even when `--experiment` scopes the Run findings, and its unbacked-number candidates need manual inspection.
5. A successful process exit is evidence of execution, not of quality. A missing baseline, split or provenance limits what can be compared. An agent's earlier summary is not a source.
6. Set the claim type; it sets the evidence needed.

   - **Improvement ("A beats B")**: baseline Run under the same conditions, same step, seeds with an interval.
   - **Causal ("because of X")**: an isolating ablation: one factor changed.
   - **Generalisation ("across datasets")**: Runs under each varied condition named.
   - **Scope word ("robust", "comprehensive")**: the count of conditions and seeds actually tested.

7. Give each claim a verdict. `yes`: supported as worded; confirm it. `partial`: supports a narrower claim; state that claim, list the missing evidence, and suggest a Run through `proposal add`. `no`: not supported; say so and what the data shows instead. Never round `partial` up. Low confidence is inconclusive: add evidence, do not commit. Repeated `partial` on one claim: ask the person whether to narrow it.
8. Check what rules cannot settle: leakage, mismatched eval code or split, selective reporting, sample quality, statistical uncertainty, and whether the result addresses the question. With concrete evidence record it, and do not duplicate a rule finding:

   ```bash
   node H/cli.mjs quality add --experiment <slug> --check claims.scope-overreach --severity warn --layer integrity \
     --text "<the problem and why it matters>" --run <slug>/<run> \
     --evidence '{"kind":"file","path":"paper/main.tex","line":212}'
   ```

   Never mark a finding accepted or dismissed; only the person does. A user-accepted finding is an acknowledged limitation, not a correction; a dismissed one is not proof the issue never existed.

9. `claim refresh --id <claim>` only when the person accepts that the Run's new results replace the recorded ones.
10. Report in three parts, then `Not checked:`.
    - Observed evidence: Run refs, values, conditions, `path:line` sources, the verdict and its command.
    - Unresolved checks: finding ids and the missing information.
    - Bounded conclusion: what can and cannot be said. Use `checks_clear` only to say no automated check is open.
    - `Not checked:` every file, claim, Run or condition left out, one reason each, or `Not checked: none`.

## Don't

- Don't call the work verified because the exit code is 0.
- Don't paste an agent's summary into "observed evidence".
- Don't accept, dismiss or resolve a person's finding, or set a conclusion.
- Don't judge a claim whose cited file or Run is missing.
- Don't report a running or unknown-state Run as a result; report its state.

## Checklist

- [ ] `verdict` read and quoted, not just the exit code
- [ ] `claim audit` and `claim scan` run; every `mismatch`, `missing-evidence`, `stale` handled
- [ ] Each claim has a type, a verdict and the evidence behind it
- [ ] New problems recorded with `quality add` and checkable evidence
- [ ] Report has observed, unresolved, bounded, and `Not checked:`

## Recovery

- No Runs: `insufficient_evidence` is expected; say the project has nothing to verify yet.
- `blocked`: read the findings; fix what is yours; list the rest with ids.
- `quality add` refuses evidence: the value or line disagrees with the file; read it again.
- Stop and ask the person when a claim needs a Run that does not exist, when the baseline is ambiguous, or before `claim refresh`.
