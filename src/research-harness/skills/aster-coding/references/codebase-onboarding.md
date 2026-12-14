---
summary: Read an unfamiliar repo in order - commands from CI, a reading path, a glossary, a first task; observed vs inferred.
when: You start in a repo you have not read, a baseline repo is inherited, or someone asks how a codebase fits together.
triggers:
  commands: ['\bgit\s+clone\b']
  prompt:
    [
      unfamiliar repo,
      new repo,
      new codebase,
      first time in this repo,
      understand this codebase,
      understand this repo,
      how does this repo work,
      walk me through the repo,
      walk me through this repo,
      onboard me,
      onboarding to,
      repo tour,
      first task in this repo,
      baseline repo,
      inherit this repo,
      inherited this codebase,
      inherited this repo,
      where is the metric computed,
      where do i start in this
    ]
  ko:
    [
      처음 보는 레포,
      코드베이스 파악,
      레포 구조,
      레포 온보딩,
      이 레포 어떻게 돌아가,
      이어받은 레포,
      상속받은 코드
    ]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-codebase-onboarding @2ab733f (MIT, (c) 2026 oh-my-hermes contributors), which adapts ideas from ECC's code-tour. Rewritten for Aster; the research entry points are Aster's own. -->

# Codebase onboarding

Give a new reader a reading order, a glossary and a safe first task, each backed by a file you opened or a command you ran.

## Why

An agent that starts editing after reading the README repeats its stale commands, misses the real entry point and invents architecture from file names. A map built from CI config and opened files costs a few minutes and stops that.

## Do

1. **Frame it.** State the audience (new contributor, maintainer, you as the next editor), the depth (quick map, architecture tour, first task), the repo root, whether it is read-only, and when you stop. With nothing stated, assume a new contributor, an architecture tour and read-only, and say so in the first line.
2. **Commands in this order:** CI config (`.github/workflows`, `.gitlab-ci.yml`), the task runner (`Makefile`, `justfile`, `package.json` scripts, `tox.ini`), the manifest (`pyproject.toml`, `package.json`, `Cargo.toml`), contributor docs, and the README last. Where the README disagrees with CI, trust CI and record the disagreement.
3. **Ownership and churn.** Read `CODEOWNERS` if present and the most-changed files: `git log --since=6.months --name-only --pretty=format: | grep . | sort | uniq -c | sort -rn | head -20`.
4. **Map.** Directories, entry points, generated surfaces, test locations, scripts, docs. Mark each line observed (you opened it), inferred, or unread. If the repo is too large for the depth, narrow to the entry point the reader touches first and list the rest as unread rather than summarising from file names.
5. **Reading path.** An ordered list of real files from product intent to architecture to core modules to tests to operations. Each entry says why it comes here and what the reader knows after it.
6. **Glossary.** Repo-specific terms, each pointing at where it is defined or used. A term with no source is an open question.
7. **Research repos** (a baseline you inherit): find the train and eval entry points (`train.py`, `main.py`, `scripts/`, the `__main__` guards), the config system and its defaults (argparse, hydra, YAML), where datasets come from and which paths or env vars they need, where the reported metric is computed (`rg -n "accuracy|f1|bleu|rouge|def evaluate"`), how seeds are set, pinned versions (`requirements*.txt`, `environment.yml`, CUDA and torch), where checkpoints come from, and the licence. Note anything that differs from the paper.
8. **First-task runway.** Two or three low-risk tasks, each with the files it touches and its verification command, and whether that command was run. A smoke run (a tiny split for ten steps) is the usual first command. Anything that installs or syncs dependencies (`npm ci`, `uv sync`, `uv run`, `pip install`) is setup: list it as not run unless the person approved running it.
9. **Docs versus code.** Report what the code does, cite both, and add the disagreement to the unknowns. Never copy secrets from config or env files; write redacted paths and the risk category.
10. **Keep it.** In an Aster project, save the map as a note: `aster research state note --section assumptions --text '<UNVERIFIED lines>'`; elsewhere offer to write it into the repo's agent instructions.

## Don't

- Don't state an architecture you did not read.
- Don't run setup or install steps from onboarding alone.
- Don't dispatch implementation from here; hand the runway to the person first.

## Checklist

- [ ] Audience, depth, boundary and stop condition named
- [ ] Commands taken from CI first, README disagreements noted
- [ ] Map lines marked observed, inferred or unread
- [ ] Reading path and glossary cite real files
- [ ] Each first task has files, a command and its run status

## Recovery

- A command could not run (no toolchain, no network, read-only): list it as not run with the reason, never as known-good.
- The person names a concrete task midway: stop at the current reading-path entry and hand over the runway so far.
