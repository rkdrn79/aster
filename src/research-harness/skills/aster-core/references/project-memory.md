---
summary: Propose what the project should remember across sessions, what memory refuses, and how the recall pack brings it back
when: you learn a dead end, server fact, lesson, decision or result that should outlive this chat, or the state brief shows a Memory section
triggers:
  commands:
    [
      '(?:cli\.mjs|aster research)\s+memory\s+(?:propose|approve|reject|defer|list|show|recall|edit|retire|sweep)\b'
    ]
  prompt:
    [
      remember this,
      project memory,
      save this lesson,
      dead end,
      server fact,
      do not forget,
      memory candidate,
      what did we learn,
      memory review
    ]
  ko: [기억해, 프로젝트 기억, 기억 검토, 막다른 길, 교훈, 잊지 마]
---

<!-- Original Aster text. The refusal rules, reason codes and retention steps follow oh-my-hermes memory governance (MIT, (c) 2026 oh-my-hermes contributors) and Hermes Agent's curator (MIT, (c) 2025 Nous Research). -->

# Project memory

A small, reviewed memory lives in `.aster/memory/` (`candidates/`, `records/`, `history/`). The person approves what matters; you carry it across sessions without filling the context.

## Why

A dead end or a server quirk that only lives in a finished chat gets rediscovered, and a guess written down as fact gets trusted. Memory keeps a few checked facts, each with where it came from, and drops the rest.

## Do

1. **Propose one fact at a time**: `aster research memory propose --type <type> --summary "<one line, at most 280 characters>" [--scope experiment:<slug>] [--source run:<experiment>/<run>] [--tag <t>]`.
   - `dead-end`: what was tried and did not work, with the Run ref. `lesson`: a rule that held, with its cause. `server-fact`: a property of one host (`--scope server:<name>`). `assumption`: `UNVERIFIED: <claim> — <basis>; check: <command>`.
   - `decision` and `claim` wait for the person. A claim must cite its evidence: `--source run:<experiment>/<run>` or `claim:<id>`. If the Run is not at stage `verified`, the card says so; do not argue it.
   - The first four types are remembered at once when they pass the refusals. They are short-lived: stale after 14 days, archived after 30, unless the person pins or keeps them.
2. **Correct, do not duplicate**: `--replaces <id>` points at the approved record that is now wrong; it moves to history when the new one is approved. A near-copy of a record, or of a text the person rejected, is refused.
3. **Never decide for the person.** `approve`, `reject`, `defer`, `edit` and `retire` are theirs: a card in Aster asks them. If they told you in chat to approve one, pass `--user-said "<their words>"`; it is recorded. Reasons are a closed set: `duplicate`, `incorrect_scope`, `insufficient_evidence`, `operator_request`, `superseded`, `run_not_verified`.
4. **Read it back**: the state brief has a `## Memory` section of about 900 tokens: pinned first, then the active Experiment, then what matches the last request. Items that did not fit are listed as omitted; `aster research memory recall --query "<topic>" --budget 2000` or `memory show --id <id>` reads more. On a message that closely matches a record you have not seen this session, Aster adds a one-line hint; each record arrives once per session.

## Don't

- Do not store secrets or tokens (name the vault or the env var), raw logs or tracebacks (store the Run ref and the command), transcripts, or progress notes ("running the sweep", "so far"); those belong in the Run or the state note.
- Do not use relative time. "Yesterday" and "in two weeks" are false tomorrow; write `2026-12-14` or the Run id.
- Do not phrase a record as an order to the reader ("you must…"); state what is true.
- Do not propose a finding you have not seen in a record. A claim without a Run is an assumption.
- Do not rely on a record marked stale without checking it; say so and propose a `--replaces` if it changed.

## Checklist

- [ ] One fact, one line, with its Run ref or file.
- [ ] Scope names the Experiment or host it is true of; `project` only when it is true everywhere.
- [ ] A claim cites a Run or claim id.
- [ ] No secret, log, transcript, progress or relative date.
- [ ] A correction uses `--replaces`.

## Recovery

- Refused: the message names the rule (`refused_secret`, `refused_relative_time`, `refused_progress_note`, `refused_duplicate`, …). Fix the text and propose again; do not rephrase to dodge a rule.
- A candidate waits for days: leave it; it expires into history after 30. Ask the person once if the next step depends on it.
- Memory and the records disagree: the records win; propose a correction.
- The Memory section is missing from the brief: run `aster research memory list`; an empty list means nothing is approved yet.
