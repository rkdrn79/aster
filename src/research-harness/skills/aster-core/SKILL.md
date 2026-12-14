---
name: aster-core
description: "Keeps an Aster project's records straight: Runs, claims, findings, notes. Use in a project with .aster/project.json to record a Run, claim or finding, read Run logs, handle a blocked command, or when started as an Experiment agent. Not for planning (aster-experiment-design), launching (aster-runs) or paper text (aster-writing)."
metadata:
  display-name: Aster research core
  short-description: Run, record and claim research work
---

# Track research work in Aster

`.aster/` holds the records Aster reads to show Experiments and Runs (a Run is a folder under `.aster/experiments/<slug>/runs/`); `.aster/claims.json` ties paper numbers to Runs. Projects set up before `.aster/` keep the same files under `research/`. You maintain them as a consequence of real research work, through the harness CLI only; the conversation is where the person directs the work.

`H` means the folder that holds `cli.mjs`: run `aster research harness-path` on the machine that holds the project and use the parent of the path it prints (`node H/cli.mjs <command>`). Add `--json` for one machine-readable object. `references/records-and-layout.md` has the SSH-host and fallback cases.

## Rules

- Launch every experiment with `run exec` (see `aster-runs`). Never run training or evaluation outside it, and never merely to fill records.
- Record every result number you write into the manuscript as a claim right after (`claim add`); the harness reads the value, you do not pass it.
- Never hand-edit `run.json`, `metrics.jsonl`, `media.jsonl`, `summary.json`, `project.json` or `claims.json`; use the harness CLI.
- Wait for jobs and Runs with `aster research wait` (in the background) or `aster research watch`, then end your turn; `aster-runs` has the rules. Never poll, sleep-loop or `tail -f`.
- Decisions are the person's: never run `proposal decide` or `plan approve`, never accept or dismiss a finding, never set a conclusion.
- Find before you read (`rg -n`), read a file once, keep command output short, read logs by excerpt (`aster research log show`), and never read Claude transcript files.
- Not sure a command or `.tex` edit is allowed? `node H/cli.mjs rules check --command '<command>'` (or `--path <file> [--content <text>]`) names the rule and the fix; the hooks enforce the same rules.
- Write assumptions you have not checked as `UNVERIFIED: <claim> — <basis>; check: <command>` in the state note (`aster research state note --section assumptions`).
- Do not delete files, move code, switch Git branches, push, or copy large artifacts as part of tracking. When results already exist elsewhere and the mapping is ambiguous, report the candidate Experiment and Run with source paths; do not guess an execution state, dataset revision, metric unit or launch commit.

## Route

Open a reference as `references/<topic>.md` beside this file, or run `aster skills get aster-core --reference <topic>`.

| Situation                                                                            | Read                                             |
| ------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Plan the experiments for a paper, a claim set, a rebuttal round or a new idea        | skill `aster-experiment-design`                  |
| Launch, wait on or triage a Run, a SLURM job, a checkpoint, another server           | skill `aster-runs`                               |
| Turn Runs into numbers: seeds, significance, tables, human evaluation                | skill `aster-analysis`                           |
| Check claims, audit integrity, get a second model's review, confirm "done"           | skill `aster-review`                             |
| NaN, divergence, hangs, OOM, nondeterminism, leakage, slow training                  | skill `aster-debug`                              |
| Write or revise paper text, or put a number into it                                  | skill `aster-writing` (and "Every number" below) |
| Answer paper reviews, or draw a figure or plot                                       | skill `aster-rebuttal`, skill `aster-figures`    |
| Start a project, link this chat to an Experiment, the layout, `context`, the Library | `references/records-and-layout.md`               |
| Continue in a fresh session, or leave notes for the next one                         | `references/state-brief-and-notes.md`            |
| Remember a dead end, server fact, lesson or decision for later sessions              | `references/project-memory.md`                   |
| Output is long, context is filling, subagents, guide sections, token use             | `references/token-discipline.md`                 |
| A command or edit was blocked, warned or denied; which rules exist                   | `references/rules-and-escapes.md`                |
| Read a Run's log, find an error across Runs, rebuild a digest                        | `references/logs-by-excerpt.md`                  |
| Report a result, record a finding, rate samples, or propose a Run                    | `references/quality-and-proposals.md`            |
| Aster started you as an Experiment agent, or a Workbench chat got a proposal         | `references/experiment-agent.md`                 |

Start a fresh project with `init` (see `references/records-and-layout.md`); `aster-research-adopt` and `aster-research-loop` are user-invoked.

## Workflow

- [ ] Before planning or reporting, read `node H/cli.mjs context` (Experiments, recent Runs with state and last/best metrics, loop budgets, claims audit summary).
- [ ] Reuse an existing Experiment slug when it fits; `experiment --name "<name>"` only for a distinct question; tell the person which Experiment you record into.
- [ ] Launch through `run exec`, wait without polling, and when a Run ends follow `aster-runs` (organize, check, annotate).
- [ ] Back every manuscript number with a claim; run `claim audit` and `claim scan` before you report results or finish a writing task.
- [ ] Before you report an Experiment result, run `verify --experiment <slug> --json` and address each open finding (`aster-review`).
- [ ] Keep the state note current in a long chat; leave the next step in it.

## Every number in the paper gets a claim

Whenever you write a result number into the manuscript, record it right after:

```bash
node H/cli.mjs claim add --text "<the sentence>" --run <slug>/<run> --metric acc --split val \
  [--select last|best|step --step <n>] [--format percent:1] [--line <n> | --anchor 'tab:main']
```

Leave out `--value`: the harness reads it from `metrics.jsonl` and refuses a `--value` that disagrees. If it refuses, fix the paper, not the claim. A number with no Run behind it that the manuscript's own tables or a project data file state (a paper written before Aster, a results CSV) stays in the paper with its source named; suggest the claim instead of withholding the number (`aster skills get aster-writing --reference citations-and-numbers` prints the rules). Add `--supporting` for evidence that backs a number without being printed, such as the baseline of a reported gain; add more evidence with `claim add-evidence --id <claim>`.

Before you report results or finish a writing task, run `claim audit` (exit 1 on `mismatch` or `missing-evidence`) and `claim scan` (result-like numbers with no claim). Fix each finding or list it in your report. Use `claim refresh --id <claim>` only when the person accepts that the Run's new results replace the recorded ones.

## Evidence stages: never claim above the stage

Each Run and claim has a stage that Aster computes from records, never from what anyone says: a Run is `planned`, `launched`, `running`, `reported`, `measured` or `verified` (or `failed`, `blocked`, `cancelled`, `stale`); a claim is `proposed`, `linked`, `supported` or `audited`. Read it with `aster research evidence <experiment>/<run>` (or `claim:<id>`), in `research status` or the state brief; it shows as `Run · reported`. `reported` needs an exit that `run exec` itself captured (`run finish` does not count), `measured` needs data in the metrics file, `verified` needs a passing `claim audit` of a claim that cites the Run, and `stale` means its code, config or metrics changed after that. Write "reproduced", "significant", "confirmed" or "state-of-the-art" (재현, 유의, 확인됨) only about a `verified` Run or an `audited` claim; below that, say the stage. The `unverified-result-words` rule warns on a `.tex` edit that does not.

## Gotchas

- Agent completion is not Run success; only the Run's recorded exit is. Your turn ending proves nothing about a job.
- A metric's `split` names data (`train`, `val`, `test`), never a seed: put the seed in the config and the Run name (`--name "C seed 42"`).
- `verify` exit code 0 is not verification: read its `verdict`. `checks_clear` means the automated checks found no open issue.
- Harness commands record this chat from the environment Aster gives its terminals; no command attaches a chat to an Experiment and none is needed.
- A Run that failed to start still counts as an attempt; rerun it as a new Run, never edit the old one.

## Good / bad

- Good: `claim add --text "..." --run lora-r16/seed-42 --metric acc --split val` right after the sentence, no `--value`.
- Bad: typing `83.4` into `main.tex` and planning to add the claim later; the rule `manuscript-number-without-claim` warns, and a number nobody can trace is what reviewers find first.
- Good: `aster research log show --run lora-r16/seed-42 --grep 'Traceback|CUDA' --tail 3` after a failure.
- Bad: `cat train.log` or `tail -f train.log`; every line is paid for again on every later turn.

## Recovery

- A harness command refuses: read the error code and fix the input; do not write the record by hand.
- `harness-path` says this Aster CLI has no bundled research harness: the host's runtime predates it. Tell the person to update Aster on the desktop and reconnect the host, and do not write records by hand meanwhile.
- A rule blocks a command: follow the rule's fix text (`references/rules-and-escapes.md`); ask the person before using an escape comment.
- Context is filling or the chat restarts: `aster research state brief` and `references/state-brief-and-notes.md`.

## Do not use when

- You only plan experiments: use `aster-experiment-design`. You are only waiting on a job: use `aster-runs`.
- The task is statistics, a plot or paper prose: use `aster-analysis`, `aster-figures` or `aster-writing`.
- The project has no `.aster/` or `research/` folder and the person has not started research work.
