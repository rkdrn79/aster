---
summary: Read the state brief in a fresh session and keep the state note (goal, UNVERIFIED assumptions, dead ends, next step)
when: a chat is long, restarts after compaction or handoff, or you reach a point another session must continue from
triggers:
  commands: ['(?:cli\.mjs|aster research)\s+state\s+(?:brief|note)\b']
  prompt:
    [
      state brief,
      state note,
      handoff,
      hand off,
      continue in a fresh session,
      after compaction,
      resume the session,
      leave notes,
      next step note,
      note for the next session,
      next session,
      what failed
    ]
  ko: [상태 브리프, 인계, 핸드오프, 이어서 작업, 다음 단계 메모, 압축 후, 다음 세션]
---

<!-- Original Aster text. The UNVERIFIED line form follows Hermes Agent's epistemic-stance rule (MIT, (c) 2025 Nous Research). -->

# State brief and notes

A long chat can continue in a fresh session that starts from the research state brief. The brief is mostly facts Aster reads from the records; four sections are written by you.

## Why

After a compaction or handoff the new session knows only what the brief and its summary carry. A goal, a dead end or an unchecked assumption that lives only in the old conversation is lost, and the next session repeats the failed attempt or treats a guess as fact.

## Do

1. **Read the brief** at the start of a continued session: `aster research state brief` (add `--session <id>` to quote that session's last request, `--max-chars N` to shrink, default 9000; `--code-facts-only` for records alone). It lists Experiments with their Runs (an Experiment with more than 30 Runs shows its counts by state and its running and latest Runs; `aster research run list` has them all), running jobs and active watches, the claims table (id, value, source, status), recent decisions, the last user request, reviewed project memory (a `Memory` section of about 900 tokens), and your notes. The latest copy is `.aster/local/state/brief.md` (git-ignored). Trust it over a summary where they differ. A `Truncated:` line means the brief ran out of its 2 s and names what it did not read; read those directly.
2. **Write the notes** with `aster research state note --section <name> --text "..."`. A new note replaces the section; `--clear` empties it. Sections:
   - `goal`: the goal and the current phase, one or two lines.
   - `assumptions`: one line each, `UNVERIFIED: <claim> — <basis>; check: <command>`. Example: `UNVERIFIED: seed 3 diverged from a bad shard — loss jumps at step 410, same batch; check: aster research log show --run lora/seed-3 --grep 'nan|inf' --context 3`.
   - `dead-ends`: what was tried and why it did not work, with the Run ref.
   - `open-questions`: what only the person or a later result can settle.
   - `next-step`: the one next action, with the command if you have it.
3. **Update at boundaries**: after a Run ends, a decision, a failed attempt, or before you hand the chat over. Move a line out of `assumptions` only when a command you ran and quoted settled it, and say which.
4. **After a compaction or resume**, Aster re-adds the brief by itself. If you do not see it, run the command; do not rebuild state from memory.
5. At about 75 to 80% of the context window, at a task boundary, Aster can continue the chat in a fresh provider session seeded with the brief (a visible "Handed off" row). Make the notes current before that boundary: a note you never wrote does not transfer.

## Don't

- Do not store logs, stack traces, file bodies or secrets in notes; store the Run ref and the command that reproduces them.
- Do not write a guess as a fact. Anything not observed in this session goes in `assumptions` with its check.
- Do not paste the whole brief back into the chat; quote the lines you act on.
- Do not use notes for decisions that belong to the person (approvals, conclusions): list them under `open-questions`.

## Checklist

- [ ] `goal` names the phase (planning, running, analysing, writing).
- [ ] Every unverified claim has a `check:` command that would settle it.
- [ ] `next-step` is one action another session could run now.
- [ ] Dead ends cite a Run ref, so the next session does not rerun them.

## Recovery

- The brief is empty or missing sections: run `aster research state brief --code-facts-only`; the records still list Runs, watches and claims. Write the four sections from what the records show, marking guesses UNVERIFIED.
- The brief and your memory disagree: the brief is built from files; check the file, then update the note.
- A note is wrong: write the section again; it replaces the old text.
- Stop and ask the person when the brief shows a decision pending (a proposal, a plan stage, a finding) that the next step depends on.
