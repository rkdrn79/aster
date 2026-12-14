---
summary: 'Keep the context small: find before read, excerpts, short output, subagent briefs, usage check, what the hooks trim'
when: output is long, the context is filling, a log or file is big, or you are about to brief a subagent
triggers:
  commands: ['(?:cli\.mjs|aster research)\s+tokens\b', '\baster\s+skills\s+get\b']
  prompt:
    [
      token usage,
      tokens spent,
      context is full,
      output is too long,
      reduce context,
      save tokens,
      brief a subagent,
      too many tokens,
      context is filling,
      keep it small,
      tokens did,
      agent sessions use,
      filling up
    ]
  ko: [토큰 아끼, 토큰 사용량, 컨텍스트가 가득, 출력이 너무 길, 서브에이전트에게]
---

<!-- Original Aster text, moved from the track skill's Token discipline section. -->

# Token discipline

Every turn re-reads this whole conversation, so each line you pull in is paid for again on every later call.

## Why

A polling loop, a whole-file read or a pasted log costs once when it happens and again on every later turn. Aster's own audit of agent chats found polling at 13 to 36 percent of cache reads; the fixes (waiting without polling, log excerpts, trimmed output) exist so the context stays small enough to hold the research state.

## Do

1. **Wait without polling.** `aster research watch --run <experiment>/<run-id> --on exit` (add `failed`, `nan` or `stall:<minutes>` as needed), or `--job <slurm-job-id>` for a plain SLURM job; create the watch, then end your turn. Never loop on `sleep`, `squeue` or `tail -f`. `aster-runs` has the full rules.
2. **Find before you read.** Locate the spot with `rg -n '<pattern>' <path>` (or `grep -n`), then read only that line range. Read a whole file only when it is short and you need all of it.
3. **Read a file once.** Read it again only if it changed (you edited it, or a command rewrote it).
4. **Keep command output short.** Add `| tail -n 40` to long output, prefer `--json` summaries, and use `aster research status --run <experiment>/<run-id>` instead of dumping logs.
5. **Read logs by excerpt.** `aster research log show --run <experiment>/<run> --tail 40 [--grep <regex>]` or `aster research log search <query>`; `node H/cli.mjs run digest <experiment>/<run>` rebuilds a Run's digest. Never `cat` a training log.
6. **Load guides by section.** `aster skills get <topic>` lists a long guide's sections with sizes; print only what your task needs with `--section "<heading>"` or `--reference <topic>`.
7. **Brief subagents narrowly.** One goal, the paths or commands it needs, and a request for a short answer (a few lines, a path, a number). They start fresh and do not see this conversation.
8. **Never read Claude transcript files** (the `.jsonl` session logs under `~/.claude/projects/`).
9. **Check usage** with `aster research tokens` (`--since all`, `--json`): where this project's tokens went, by kind of cache read, subagent share, job polls and re-reads.

## What the hooks do for you

- A tool result over about 4 KB is trimmed to its head, its tail and its error lines, with the path of the saved full output. Add `# aster: full-output` to one command when the whole output is the point. `aster skills get` is never trimmed.
- Reading an unchanged file again gets a note ("has not changed since you read it at ..."); repeat the same read and it goes through. The memory resets on compaction.
- The same failing call repeated (3 times within 30 minutes) gets one redirect, then the person is notified.
- Long sleeps, `tail -f` and repeated status checks of the same job are denied (`aster-runs`).
- Context policy: trimming gets harder at about 60% of the window, a handoff is offered at 75 to 80% at a task boundary, and 85% is the hard line.

## Don't

- Do not paste a log, a stack trace or a file body into the chat; give the path, the line range and the command that reproduces it.
- Do not run a command twice to see more of its output; rerun it with `--grep`, `--tail` or `--json` once.
- Do not hand a subagent this conversation's whole job.

## Checklist

- [ ] The last 3 outputs you pulled in were each under about 40 lines, or an excerpt.
- [ ] No file was read twice without a change in between.
- [ ] Subagent briefs name one goal and a short expected answer.
- [ ] Waiting is done with `wait` or `watch`, not sleep.

## Recovery

- The output you needed was trimmed: open the saved full-output path the hook printed with a ranged read, or rerun with `# aster: full-output`.
- The context is past 60% and the task is not near done: write the state note (`aster research state note`), then continue; a handoff keeps the notes.
- Stop and ask the person before deleting logs or checkpoints to save space.
